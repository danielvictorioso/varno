using System.Globalization;
using Microsoft.EntityFrameworkCore;
using Store.Api.Data;
using Store.Api.Domain;
using Store.Api.Infrastructure;

namespace Store.Api.Features.Catalog;

public interface ICatalogService
{
    Task<IReadOnlyList<CategoryDto>> CategoriesAsync(CancellationToken ct);

    Task<ProductListDto> ListAsync(string? category, string? cursor, int? limit, CancellationToken ct);

    Task<ProductDetailDto> DetailAsync(string slug, CancellationToken ct);
}

public sealed class CatalogService(StoreDbContext db) : ICatalogService
{
    public async Task<IReadOnlyList<CategoryDto>> CategoriesAsync(CancellationToken ct) =>
        await db.Categories.AsNoTracking().OrderBy(c => c.SortOrder).ThenBy(c => c.Slug)
            .Select(c => new CategoryDto(c.Id, c.Slug, c.Name)).ToListAsync(ct);

    public async Task<ProductListDto> ListAsync(string? category, string? cursor, int? limit, CancellationToken ct)
    {
        var take = Cursor.Limit(limit);
        var baseQuery = db.Products.AsNoTracking().Where(p => p.Status == ProductStatus.Active);
        if (!string.IsNullOrWhiteSpace(category))
        {
            baseQuery = baseQuery.Where(p => p.Category.Slug == category);
        }

        var total = await baseQuery.CountAsync(ct);

        var page = baseQuery.Select(p => new
        {
            Product = p,
            RankKey = p.FeaturedRank ?? int.MaxValue,
        });
        if (!string.IsNullOrEmpty(cursor))
        {
            var parts = Cursor.Decode(cursor, 3);
            if (!int.TryParse(parts[0], NumberStyles.Integer, CultureInfo.InvariantCulture, out var rank)
                || !long.TryParse(parts[1], NumberStyles.Integer, CultureInfo.InvariantCulture, out var ticks)
                || !Guid.TryParse(parts[2], out var id))
            {
                throw new ApiException(ProblemCodes.ValidationFailed, "The cursor is not valid.", [new ProblemError("cursor", "is not valid")]);
            }

            var created = new DateTimeOffset(ticks, TimeSpan.Zero);
            page = page.Where(x => x.RankKey > rank
                || (x.RankKey == rank && x.Product.CreatedAt < created)
                || (x.RankKey == rank && x.Product.CreatedAt == created && x.Product.Id.CompareTo(id) > 0));
        }

        var rows = await page
            .OrderBy(x => x.RankKey).ThenByDescending(x => x.Product.CreatedAt).ThenBy(x => x.Product.Id)
            .Take(take + 1)
            .Select(x => new
            {
                x.Product.Id, x.Product.Slug, x.Product.Name, x.Product.Tagline, x.Product.Kind,
                CategoryId = x.Product.Category.Id, CategorySlug = x.Product.Category.Slug, CategoryName = x.Product.Category.Name,
                x.Product.RatingAvg, x.Product.RatingCount, x.Product.CreatedAt, x.RankKey,
                FromPrice = x.Product.Variants.Where(v => v.IsActive).Min(v => (int?)v.PriceCents),
                CompareAt = x.Product.Variants.Where(v => v.IsActive).OrderBy(v => v.PriceCents).ThenBy(v => v.Position)
                    .Select(v => v.CompareAtCents).FirstOrDefault(),
                InStock = x.Product.Variants.Any(v => v.IsActive && v.StockOnHand - v.StockReserved > 0),
                Image = x.Product.Images.OrderBy(i => i.Position).Select(i => new { i.Url, i.Alt, i.VariantId }).FirstOrDefault(),
            })
            .ToListAsync(ct);

        var items = rows.Take(take).Select(r => new ProductCardDto(
            r.Id, r.Slug, r.Name, r.Tagline, r.Kind, new CategoryDto(r.CategoryId, r.CategorySlug, r.CategoryName),
            r.FromPrice ?? 0, r.CompareAt,
            r.Image is null ? new ImageDto(string.Empty, r.Name, null) : new ImageDto(r.Image.Url, r.Image.Alt, r.Image.VariantId),
            r.RatingAvg, r.RatingCount, r.InStock)).ToList();

        string? next = null;
        if (rows.Count > take)
        {
            var last = rows[take - 1];
            next = Cursor.Encode(last.RankKey.ToString(CultureInfo.InvariantCulture),
                last.CreatedAt.UtcTicks.ToString(CultureInfo.InvariantCulture), last.Id.ToString());
        }

        return new ProductListDto(items, next, total);
    }

    public async Task<ProductDetailDto> DetailAsync(string slug, CancellationToken ct)
    {
        var p = await db.Products.AsNoTracking().AsSplitQuery()
            .Include(x => x.Category).Include(x => x.Variants.Where(v => v.IsActive).OrderBy(v => v.Position)).Include(x => x.Images.OrderBy(i => i.Position))
            .FirstOrDefaultAsync(x => x.Slug == slug && x.Status == ProductStatus.Active, ct)
            ?? throw new ApiException(ProblemCodes.NotFound, "That product does not exist.");

        var variants = p.Variants.Select(v => new VariantDto(
            v.Id, v.Sku, v.Name, JsonDocs.Parse(v.Options), v.PriceCents, v.CompareAtCents,
            Math.Max(0, v.StockOnHand - v.StockReserved), v.IsActive)).ToList();
        var images = p.Images.Select(i => new ImageDto(i.Url, i.Alt, i.VariantId)).ToList();
        var cheapest = p.Variants.OrderBy(v => v.PriceCents).ThenBy(v => v.Position).FirstOrDefault();
        return new ProductDetailDto(
            p.Id, p.Slug, p.Name, p.Tagline, p.Kind, new CategoryDto(p.Category.Id, p.Category.Slug, p.Category.Name),
            cheapest?.PriceCents ?? 0, cheapest?.CompareAtCents,
            images.FirstOrDefault() ?? new ImageDto(string.Empty, p.Name, null), p.RatingAvg, p.RatingCount,
            variants.Any(v => v.Available > 0),
            p.Description, JsonDocs.Parse(p.Specs), JsonDocs.Parse(p.Model), variants, images);
    }
}
