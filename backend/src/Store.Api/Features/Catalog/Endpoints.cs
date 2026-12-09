using Store.Api.Data;

namespace Store.Api.Features.Catalog;

public static class CatalogEndpoints
{
    public static IEndpointRouteBuilder MapCatalog(this IEndpointRouteBuilder app)
    {
        var group = app.MapGroup("/api/v1");
        group.MapGet("/categories", async (ICatalogService catalog, CancellationToken ct) => Results.Ok(await catalog.CategoriesAsync(ct)));
        group.MapGet("/products", async (
            string? category, string? q, int? priceMin, int? priceMax, string[]? material, int[]? caseSize, bool? inStock,
            string? sort, string? cursor, int? limit, ICatalogService catalog, CancellationToken ct) =>
            Results.Ok(await catalog.ListAsync(
                new ProductListQuery(category, q, priceMin, priceMax, material ?? [], caseSize ?? [], inStock ?? false, sort, cursor, limit), ct)));
        group.MapGet("/products/{slug}", async (string slug, ICatalogService catalog, CancellationToken ct) =>
            Results.Ok(await catalog.DetailAsync(slug, ct)));
        group.MapGet("/products/compare", async (string? slugs, StoreDbContext db, ICatalogService catalog, CancellationToken ct) =>
            Results.Ok(await new RelatedService(db).CompareAsync(slugs, catalog, ct)));
        group.MapGet("/products/{slug}/related", async (string slug, StoreDbContext db, CancellationToken ct) =>
            Results.Ok(await new RelatedService(db).RelatedAsync(slug, ct)));
        return app;
    }
}
