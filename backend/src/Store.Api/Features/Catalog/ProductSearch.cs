using System.Globalization;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Npgsql;
using NpgsqlTypes;
using Store.Api.Data;
using Store.Api.Infrastructure;

namespace Store.Api.Features.Catalog;

/// <summary>
/// Search, filters, sorts, keyset paging and disjunctive facets in one round trip (a single CTE statement).
/// Only fixed SQL fragments are concatenated; every user value travels as a parameter.
/// </summary>
public sealed class ProductSearch(StoreDbContext db)
{
    private static readonly string[] Sorts = ["featured", "newest", "price_asc", "price_desc", "rating"];
    private const string RelevanceSort = "relevance";
    private const string CreatedFormat = "yyyy-MM-dd'T'HH:mm:ss.ffffff";
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);

    internal sealed class Row
    {
        public int Total { get; set; }
        public string Items { get; set; } = "[]";
        public string Materials { get; set; } = "[]";
        public string CaseSizes { get; set; } = "[]";
        public int? PriceMin { get; set; }
        public int? PriceMax { get; set; }
    }

    internal sealed record ItemJson(
        Guid Id, string Slug, string Name, string Tagline, string Kind, CategoryDto Category, int FromPriceCents, int? CompareAtCents,
        ImageDto? Image, decimal RatingAvg, int RatingCount, bool InStock, int RankKey, string CreatedAt, int PriceKey, string TextRank);

    internal sealed record FacetJson<T>(T Value, int Count);

    public async Task<ProductListDto> RunAsync(ProductListQuery query, CancellationToken ct)
    {
        var take = Cursor.Limit(query.Limit);
        var q = query.Q?.Trim();
        if (q is { Length: > 100 })
        {
            throw Invalid("q", "must be at most 100 characters");
        }

        var hasQ = !string.IsNullOrEmpty(q);
        if (query.Sort is not null && !Sorts.Contains(query.Sort))
        {
            throw Invalid("sort", "must be one of featured, newest, price_asc, price_desc, rating");
        }

        if (query.PriceMin is < 0 || query.PriceMax is < 0 || (query.PriceMin is { } lo && query.PriceMax is { } hi && lo > hi))
        {
            throw Invalid("priceMin", "must be zero or more and not above priceMax");
        }

        if (query.Materials.Count > 20 || query.Materials.Any(m => string.IsNullOrWhiteSpace(m) || m.Length > 60) || query.CaseSizes.Count > 20)
        {
            throw Invalid("material", "has too many or invalid values");
        }

        var sort = query.Sort ?? (hasQ ? RelevanceSort : "featured");
        var materials = query.Materials.Select(m => m.Trim().ToLowerInvariant()).Distinct().Order().ToArray();
        var caseSizes = query.CaseSizes.Distinct().Order().ToArray();
        var category = string.IsNullOrWhiteSpace(query.Category) ? null : query.Category;
        var filterHash = FilterHash(category, hasQ ? q : null, query.PriceMin, query.PriceMax, materials, caseSizes, query.InStock);

        var args = new List<NpgsqlParameter>();
        NpgsqlParameter Param(string name, NpgsqlDbType type, object value)
        {
            var p = new NpgsqlParameter(name, type) { Value = value };
            args.Add(p);
            return p;
        }

        var where = new StringBuilder("p.status = 'active'");
        if (category is not null)
        {
            Param("category", NpgsqlDbType.Text, category);
            where.Append(" AND p.category_id = (SELECT id FROM categories WHERE slug = @category)");
        }

        string rankExpr = "0::numeric";
        if (hasQ)
        {
            Param("q", NpgsqlDbType.Text, q!);
            where.Append(" AND p.search @@ websearch_to_tsquery('english', @q)");
            rankExpr = "round(ts_rank(p.search, websearch_to_tsquery('english', @q))::numeric, 6)";
        }

        var materialOk = "true";
        if (materials.Length > 0)
        {
            Param("materials", NpgsqlDbType.Array | NpgsqlDbType.Text, materials);
            materialOk = "coalesce(b.material = ANY(@materials), false)";
        }

        var caseOk = "true";
        if (caseSizes.Length > 0)
        {
            Param("caseSizes", NpgsqlDbType.Array | NpgsqlDbType.Integer, caseSizes);
            caseOk = "coalesce(b.case_size = ANY(@caseSizes), false)";
        }

        var priceParts = new List<string>();
        if (query.PriceMin is { } min)
        {
            Param("priceMin", NpgsqlDbType.Integer, min);
            priceParts.Add("b.min_price >= @priceMin");
        }

        if (query.PriceMax is { } max)
        {
            Param("priceMax", NpgsqlDbType.Integer, max);
            priceParts.Add("b.min_price <= @priceMax");
        }

        var priceOk = priceParts.Count == 0 ? "true" : $"coalesce({string.Join(" AND ", priceParts)}, false)";
        var stockWhere = query.InStock ? "WHERE b.in_stock" : string.Empty;
        var priceNull = sort == "price_desc" ? "0" : "2147483647";

        var (order, keyset) = BuildOrder(sort, query.Cursor, filterHash, Param);
        Param("take", NpgsqlDbType.Integer, take + 1);

        var sql = $"""
            WITH b AS (
              SELECT p.id, p.created_at, p.rating_avg, p.rating_count,
                coalesce(p.featured_rank, 2147483647) AS rank_key,
                (SELECT min(v.price_cents) FROM product_variants v WHERE v.product_id = p.id AND v.is_active) AS min_price,
                EXISTS (SELECT 1 FROM product_variants v WHERE v.product_id = p.id AND v.is_active AND v.stock_on_hand - v.stock_reserved > 0) AS in_stock,
                p.specs->>'material' AS material_raw,
                lower(p.specs->>'material') AS material,
                CASE WHEN p.specs->>'caseSizeMm' ~ '^[0-9]+$' THEN (p.specs->>'caseSizeMm')::int END AS case_size,
                {rankExpr} AS text_rank
              FROM products p WHERE {where}
            ), f AS (
              SELECT b.*, coalesce(b.min_price, {priceNull}) AS price_key,
                {materialOk} AS m_ok, {caseOk} AS c_ok, {priceOk} AS p_ok
              FROM b {stockWhere}
            ), s AS (
              SELECT * FROM f WHERE m_ok AND c_ok AND p_ok
            ), page AS (
              SELECT s.*, row_number() OVER (ORDER BY {order}) AS ord FROM s WHERE {keyset} ORDER BY ord LIMIT @take
            )
            SELECT
              (SELECT count(*) FROM s)::int AS total,
              coalesce((
                SELECT json_agg(json_build_object(
                  'id', p.id, 'slug', p.slug, 'name', p.name, 'tagline', p.tagline, 'kind', p.kind,
                  'category', json_build_object('id', c.id, 'slug', c.slug, 'name', c.name),
                  'fromPriceCents', coalesce(pg.min_price, 0), 'compareAtCents', cv.compare_at_cents,
                  'image', CASE WHEN im.url IS NULL THEN NULL ELSE json_build_object('url', im.url, 'alt', im.alt, 'variantId', im.variant_id) END,
                  'ratingAvg', p.rating_avg, 'ratingCount', p.rating_count, 'inStock', pg.in_stock,
                  'rankKey', pg.rank_key,
                  'createdAt', to_char(p.created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US'),
                  'priceKey', pg.price_key, 'textRank', pg.text_rank::text) ORDER BY pg.ord)
                FROM page pg
                JOIN products p ON p.id = pg.id
                JOIN categories c ON c.id = p.category_id
                LEFT JOIN LATERAL (SELECT v.compare_at_cents FROM product_variants v WHERE v.product_id = p.id AND v.is_active
                                   ORDER BY v.price_cents, v.position LIMIT 1) cv ON true
                LEFT JOIN LATERAL (SELECT i.url, i.alt, i.variant_id FROM product_images i WHERE i.product_id = p.id
                                   ORDER BY i.position LIMIT 1) im ON true
              ), '[]'::json)::text AS items,
              coalesce((
                SELECT json_agg(json_build_object('value', x.value, 'count', x.n) ORDER BY x.n DESC, x.value)
                FROM (SELECT min(material_raw) AS value, count(*)::int AS n FROM f WHERE c_ok AND p_ok AND material IS NOT NULL GROUP BY material) x
              ), '[]'::json)::text AS materials,
              coalesce((
                SELECT json_agg(json_build_object('value', x.case_size, 'count', x.n) ORDER BY x.case_size)
                FROM (SELECT case_size, count(*)::int AS n FROM f WHERE m_ok AND p_ok AND case_size IS NOT NULL GROUP BY case_size) x
              ), '[]'::json)::text AS case_sizes,
              (SELECT min(min_price) FROM f WHERE m_ok AND c_ok) AS price_min,
              (SELECT max(min_price) FROM f WHERE m_ok AND c_ok) AS price_max
            """;

        var row = (await db.Database.SqlQueryRaw<Row>(sql, [.. args]).ToListAsync(ct)).Single();
        var rows = JsonSerializer.Deserialize<List<ItemJson>>(row.Items, Json) ?? [];

        var items = rows.Take(take).Select(r => new ProductCardDto(
            r.Id, r.Slug, r.Name, r.Tagline, r.Kind, r.Category, r.FromPriceCents, r.CompareAtCents,
            r.Image ?? new ImageDto(string.Empty, r.Name, null), r.RatingAvg, r.RatingCount, r.InStock)).ToList();

        string? next = null;
        if (rows.Count > take)
        {
            next = NextCursor(sort, filterHash, rows[take - 1]);
        }

        var facets = new Facets(
            [.. (JsonSerializer.Deserialize<List<FacetJson<string>>>(row.Materials, Json) ?? []).Select(f => new FacetValue<string>(f.Value, f.Count))],
            [.. (JsonSerializer.Deserialize<List<FacetJson<int>>>(row.CaseSizes, Json) ?? []).Select(f => new FacetValue<int>(f.Value, f.Count))],
            new PriceRange(row.PriceMin ?? 0, row.PriceMax ?? 0));
        return new ProductListDto(items, next, row.Total, facets);
    }

    private static (string Order, string Keyset) BuildOrder(string sort, string? cursor, string filterHash, Func<string, NpgsqlDbType, object, NpgsqlParameter> param)
    {
        var order = sort switch
        {
            "featured" => "rank_key ASC, created_at DESC, id ASC",
            RelevanceSort => "text_rank DESC, id ASC",
            "newest" => "created_at DESC, id ASC",
            "price_asc" => "price_key ASC, id ASC",
            "price_desc" => "price_key DESC, id ASC",
            _ => "rating_avg DESC, rating_count DESC, id ASC",
        };
        if (string.IsNullOrEmpty(cursor))
        {
            return (order, "true");
        }

        // [sort, filterHash, k1, k2, id]
        var parts = Cursor.Decode(cursor, 5);
        if (parts[0] != sort || parts[1] != filterHash || !Guid.TryParse(parts[4], out var id))
        {
            throw Invalid("cursor", "does not belong to this sort and filter set");
        }

        var inv = CultureInfo.InvariantCulture;
        try
        {
            param("cid", NpgsqlDbType.Uuid, id);
            switch (sort)
            {
                case "featured":
                    param("k1", NpgsqlDbType.Integer, int.Parse(parts[2], inv));
                    param("k2", NpgsqlDbType.TimestampTz, ParseCreated(parts[3]));
                    return (order, "(rank_key > @k1 OR (rank_key = @k1 AND created_at < @k2) OR (rank_key = @k1 AND created_at = @k2 AND id > @cid))");
                case RelevanceSort:
                    param("k1", NpgsqlDbType.Numeric, decimal.Parse(parts[2], inv));
                    return (order, "(text_rank < @k1 OR (text_rank = @k1 AND id > @cid))");
                case "newest":
                    param("k1", NpgsqlDbType.TimestampTz, ParseCreated(parts[2]));
                    return (order, "(created_at < @k1 OR (created_at = @k1 AND id > @cid))");
                case "price_asc":
                    param("k1", NpgsqlDbType.Integer, int.Parse(parts[2], inv));
                    return (order, "(price_key > @k1 OR (price_key = @k1 AND id > @cid))");
                case "price_desc":
                    param("k1", NpgsqlDbType.Integer, int.Parse(parts[2], inv));
                    return (order, "(price_key < @k1 OR (price_key = @k1 AND id > @cid))");
                default:
                    param("k1", NpgsqlDbType.Numeric, decimal.Parse(parts[2], inv));
                    param("k2", NpgsqlDbType.Integer, int.Parse(parts[3], inv));
                    return (order, "(rating_avg < @k1 OR (rating_avg = @k1 AND rating_count < @k2) OR (rating_avg = @k1 AND rating_count = @k2 AND id > @cid))");
            }
        }
        catch (Exception ex) when (ex is FormatException or OverflowException)
        {
            throw Invalid("cursor", "is not valid");
        }
    }

    private static string NextCursor(string sort, string filterHash, ItemJson last)
    {
        var inv = CultureInfo.InvariantCulture;
        var id = last.Id.ToString();
        return sort switch
        {
            "featured" => Cursor.Encode(sort, filterHash, last.RankKey.ToString(inv), last.CreatedAt, id),
            RelevanceSort => Cursor.Encode(sort, filterHash, last.TextRank, "-", id),
            "newest" => Cursor.Encode(sort, filterHash, last.CreatedAt, "-", id),
            "price_asc" or "price_desc" => Cursor.Encode(sort, filterHash, last.PriceKey.ToString(inv), "-", id),
            _ => Cursor.Encode(sort, filterHash, last.RatingAvg.ToString(inv), last.RatingCount.ToString(inv), id),
        };
    }

    private static DateTime ParseCreated(string text) =>
        DateTime.SpecifyKind(DateTime.ParseExact(text, CreatedFormat, CultureInfo.InvariantCulture, DateTimeStyles.None), DateTimeKind.Utc);

    private static string FilterHash(string? category, string? q, int? min, int? max, string[] materials, int[] sizes, bool inStock)
    {
        var text = string.Join('\u001f', category, q, min, max, string.Join(',', materials), string.Join(',', sizes), inStock);
        return Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(text)))[..12];
    }

    private static ApiException Invalid(string field, string message) =>
        new(ProblemCodes.ValidationFailed, "The query is not valid.", [new ProblemError(field, message)]);
}
