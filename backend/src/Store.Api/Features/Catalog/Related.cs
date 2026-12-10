using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Store.Api.Data;
using Store.Api.Domain;
using Store.Api.Infrastructure;

namespace Store.Api.Features.Catalog;

/// <summary>Related products and compare, both over active products only.</summary>
public sealed class RelatedService(StoreDbContext db)
{
    private const int Max = 8;

    public async Task<RelatedProductsDto> RelatedAsync(string slug, CancellationToken ct)
    {
        var product = await db.Products.AsNoTracking().Include(p => p.Variants)
            .FirstOrDefaultAsync(p => p.Slug == slug && p.Status == ProductStatus.Active, ct)
            ?? throw new ApiException(ProblemCodes.NotFound, "That product does not exist.");

        var sameIds = await db.Products.AsNoTracking()
            .Where(p => p.CategoryId == product.CategoryId && p.Id != product.Id && p.Status == ProductStatus.Active)
            .OrderBy(p => p.FeaturedRank == null).ThenBy(p => p.FeaturedRank).ThenByDescending(p => p.CreatedAt).ThenBy(p => p.Id)
            .Select(p => p.Id).Take(Max).ToListAsync(ct);

        var fitIds = new List<Guid>();
        var target = product.Kind switch { "watch" => "strap", "strap" => "watch", _ => null };
        if (target is not null)
        {
            var mine = Widths(product);
            var candidates = await db.Products.AsNoTracking().Include(p => p.Variants)
                .Where(p => p.Kind == target && p.Status == ProductStatus.Active)
                .OrderBy(p => p.FeaturedRank == null).ThenBy(p => p.FeaturedRank).ThenByDescending(p => p.CreatedAt).ThenBy(p => p.Id)
                .ToListAsync(ct);
            fitIds = candidates.Where(c => Widths(c).Overlaps(mine)).Select(c => c.Id).Take(Max).ToList();
        }

        return new RelatedProductsDto(await ProductCards.LoadAsync(db, sameIds, ct), await ProductCards.LoadAsync(db, fitIds, ct));
    }

    public async Task<IReadOnlyList<ProductDetailDto>> CompareAsync(string? slugs, ICatalogService catalog, CancellationToken ct)
    {
        var list = (slugs ?? string.Empty).Split(',', StringSplitOptions.TrimEntries | StringSplitOptions.RemoveEmptyEntries);
        if (list.Length is < 2 or > 3 || list.Distinct(StringComparer.Ordinal).Count() != list.Length)
        {
            throw new ApiException(ProblemCodes.ValidationFailed, "Pick two or three different products to compare.",
                [new ProblemError("slugs", "must list 2 or 3 different product slugs")]);
        }

        var found = await db.Products.AsNoTracking().Where(p => list.Contains(p.Slug) && p.Status == ProductStatus.Active).Select(p => p.Slug).ToListAsync(ct);
        var missing = list.Where(s => !found.Contains(s)).ToList();
        if (missing.Count > 0)
        {
            throw new ApiException(ProblemCodes.ValidationFailed, "Some products are not available to compare.",
                [new ProblemError("slugs", "unknown or unavailable: " + string.Join(", ", missing))]);
        }

        var result = new List<ProductDetailDto>(list.Length);
        foreach (var slug in list)
        {
            result.Add(await catalog.DetailAsync(slug, ct));
        }

        return result;
    }

    /// <summary>Lug or strap widths in mm: the spec value, a <c>widths</c> list and the variants' <c>lugWidthMm</c> options.</summary>
    internal static HashSet<int> Widths(Product p)
    {
        var set = new HashSet<int>();
        try
        {
            using var doc = JsonDocument.Parse(string.IsNullOrWhiteSpace(p.Specs) ? "{}" : p.Specs);
            var root = doc.RootElement;
            foreach (var name in new[] { "lugWidthMm", "widthMm" })
            {
                if (root.TryGetProperty(name, out var v) && v.ValueKind == JsonValueKind.Number && v.TryGetInt32(out var n))
                {
                    set.Add(n);
                }
            }

            if (p.Kind == "strap" && root.TryGetProperty("widths", out var arr) && arr.ValueKind == JsonValueKind.Array)
            {
                foreach (var e in arr.EnumerateArray())
                {
                    if (e.ValueKind == JsonValueKind.Number && e.TryGetInt32(out var n))
                    {
                        set.Add(n);
                    }
                }
            }
        }
        catch (JsonException)
        {
        }

        if (p.Kind == "strap")
        {
            foreach (var variant in p.Variants.Where(v => v.IsActive))
            {
                try
                {
                    using var doc = JsonDocument.Parse(string.IsNullOrWhiteSpace(variant.Options) ? "{}" : variant.Options);
                    if (doc.RootElement.TryGetProperty("lugWidthMm", out var w) && int.TryParse(w.ToString(), out var n))
                    {
                        set.Add(n);
                    }
                }
                catch (JsonException)
                {
                }
            }
        }

        return set;
    }
}
