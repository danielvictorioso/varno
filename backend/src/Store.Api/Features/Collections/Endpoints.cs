using Store.Api.Infrastructure;

namespace Store.Api.Features.Collections;

public static class CollectionEndpoints
{
    public static IEndpointRouteBuilder MapCollections(this IEndpointRouteBuilder app)
    {
        var pub = app.MapGroup("/api/v1/collections");
        pub.MapGet("", async (ICollectionService svc, CancellationToken ct) => Results.Ok(await svc.ListPublishedAsync(ct)));
        pub.MapGet("/{slug}", async (string slug, ICollectionService svc, CancellationToken ct) => Results.Ok(await svc.GetPublishedAsync(slug, ct)));

        var admin = app.MapGroup("/api/v1/admin").RequireAuthorization(Policies.StaffOrAdmin);
        admin.MapGet("/collections", async (ICollectionService svc, CancellationToken ct) => Results.Ok(await svc.AdminListAsync(ct)));
        admin.MapGet("/collections/{id:guid}", async (Guid id, ICollectionService svc, CancellationToken ct) => Results.Ok(await svc.AdminGetAsync(id, ct)));
        admin.MapPost("/collections", async (AdminCollectionRequest request, ICollectionService svc, CancellationToken ct) =>
        {
            var created = await svc.CreateAsync(request, ct);
            return Results.Created($"/api/v1/admin/collections/{created.Id}", created);
        });
        admin.MapPut("/collections/{id:guid}", async (Guid id, AdminCollectionRequest request, ICollectionService svc, CancellationToken ct) =>
            Results.Ok(await svc.ReplaceAsync(id, request, ct)));
        admin.MapDelete("/collections/{id:guid}", async (Guid id, ICollectionService svc, CancellationToken ct) =>
        {
            await svc.DeleteAsync(id, ct);
            return Results.NoContent();
        });
        admin.MapGet("/merchandising/featured", async (ICollectionService svc, CancellationToken ct) => Results.Ok(await svc.GetFeaturedAsync(ct)));
        admin.MapPut("/merchandising/featured", async (FeaturedRequest request, ICollectionService svc, CancellationToken ct) =>
            Results.Ok(await svc.SetFeaturedAsync(request, ct)));
        return app;
    }
}
