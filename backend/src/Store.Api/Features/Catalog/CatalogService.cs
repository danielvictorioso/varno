using Microsoft.EntityFrameworkCore;
using Store.Api.Data;
using Store.Api.Domain;
using Store.Api.Infrastructure;

namespace Store.Api.Features.Catalog;

public interface ICatalogService
{
    Task<IReadOnlyList<CategoryDto>> CategoriesAsync(CancellationToken ct);

    Task<ProductListDto> ListAsync(ProductListQuery query, CancellationToken ct);

    Task<ProductDetailDto> DetailAsync(string slug, CancellationToken ct);
}

public sealed class CatalogService(StoreDbContext db) : ICatalogService
{
    public async Task<IReadOnlyList<CategoryDto>> CategoriesAsync(CancellationToken ct) =>
        await db.Categories.AsNoTracking().OrderBy(c => c.SortOrder).ThenBy(c => c.Slug)
            .Select(c => new CategoryDto(c.Id, c.Slug, c.Name)).ToListAsync(ct);

    public Task<ProductListDto> ListAsync(ProductListQuery query, CancellationToken ct) => new ProductSearch(db).RunAsync(query, ct);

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
