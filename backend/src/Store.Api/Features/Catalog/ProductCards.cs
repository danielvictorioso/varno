using Microsoft.EntityFrameworkCore;
using Store.Api.Data;
using Store.Api.Domain;

namespace Store.Api.Features.Catalog;

/// <summary>Builds <see cref="ProductCardDto"/> rows for a set of active products, keeping the order of the ids given.</summary>
public static class ProductCards
{
    public static async Task<List<ProductCardDto>> LoadAsync(StoreDbContext db, IReadOnlyList<Guid> ids, CancellationToken ct)
    {
        if (ids.Count == 0)
        {
            return [];
        }

        var rows = await db.Products.AsNoTracking().AsSplitQuery()
            .Where(p => ids.Contains(p.Id) && p.Status == ProductStatus.Active)
            .Include(p => p.Category)
            .Include(p => p.Variants.Where(v => v.IsActive).OrderBy(v => v.Position))
            .Include(p => p.Images.OrderBy(i => i.Position))
            .ToListAsync(ct);
        var byId = rows.ToDictionary(p => p.Id);
        var cards = new List<ProductCardDto>(ids.Count);
        foreach (var id in ids)
        {
            if (byId.TryGetValue(id, out var p))
            {
                cards.Add(Card(p));
            }
        }

        return cards;
    }

    public static ProductCardDto Card(Product p)
    {
        var cheapest = p.Variants.OrderBy(v => v.PriceCents).ThenBy(v => v.Position).FirstOrDefault();
        var image = p.Images.OrderBy(i => i.Position).FirstOrDefault();
        return new ProductCardDto(
            p.Id, p.Slug, p.Name, p.Tagline, p.Kind, new CategoryDto(p.Category.Id, p.Category.Slug, p.Category.Name),
            cheapest?.PriceCents ?? 0, cheapest?.CompareAtCents,
            image is null ? null : new ImageDto(image.Url, image.Alt, image.VariantId),
            p.RatingAvg, p.RatingCount, p.Variants.Any(v => Math.Max(0, v.StockOnHand - v.StockReserved) > 0));
    }
}
