using Store.Api.Features.Orders;
using Store.Api.Infrastructure;

namespace Store.Api.Features.Admin;

public static class AdminEndpoints
{
    public static IEndpointRouteBuilder MapAdmin(this IEndpointRouteBuilder app)
    {
        var admin = app.MapGroup("/api/v1/admin").RequireAuthorization(Policies.StaffOrAdmin);

        admin.MapGet("/summary", async (IAdminSummaryService summary, CancellationToken ct) => Results.Ok(await summary.GetAsync(ct)));

        admin.MapGet("/products", async (string? q, string? status, string? cursor, int? limit, IAdminProductService products, CancellationToken ct) =>
            Results.Ok(await products.ListAsync(q, status, cursor, limit, ct)));
        admin.MapGet("/products/{id:guid}", async (Guid id, HttpContext http, IAdminProductService products, CancellationToken ct) =>
            WithETag(http, await products.GetAsync(id, ct), StatusCodes.Status200OK));
        admin.MapPost("/products", async (AdminProductRequest request, HttpContext http, IAdminProductService products, CancellationToken ct) =>
            WithETag(http, await products.CreateAsync(request, ct), StatusCodes.Status201Created));
        admin.MapPut("/products/{id:guid}", async (Guid id, AdminProductRequest request, HttpContext http, IAdminProductService products, CancellationToken ct) =>
            WithETag(http, await products.ReplaceAsync(id, http.Request.Headers.IfMatch.ToString(), request, ct), StatusCodes.Status200OK));
        admin.MapPatch("/variants/{id:guid}/stock", async (Guid id, StockRequest request, IAdminProductService products, CancellationToken ct) =>
            Results.Ok(await products.SetStockAsync(id, request, ct)));

        admin.MapGet("/orders", async (string? status, string? q, string? cursor, int? limit, IAdminOrderService orders, CancellationToken ct) =>
            Results.Ok(await orders.ListAsync(status, q, cursor, limit, ct)));
        admin.MapGet("/orders/{id:guid}", async (Guid id, IOrderQueryService orders, CancellationToken ct) => Results.Ok(await orders.GetByIdAsync(id, ct)));
        admin.MapPost("/orders/{id:guid}/status", async (Guid id, OrderStatusRequest request, IAdminOrderService orders, CancellationToken ct) =>
            Results.Ok(await orders.TransitionAsync(id, request, ct)));

        admin.MapGet("/reviews", async (string? status, string? cursor, int? limit, IAdminReviewService reviews, CancellationToken ct) =>
            Results.Ok(await reviews.ListAsync(status, cursor, limit, ct)));
        admin.MapPatch("/reviews/{id:guid}", async (Guid id, ReviewStatusRequest request, IAdminReviewService reviews, CancellationToken ct) =>
            Results.Ok(await reviews.SetStatusAsync(id, request, ct)));
        admin.MapTeam();
        return app;
    }

    private static IResult WithETag(HttpContext http, AdminProductWrite write, int status)
    {
        http.Response.Headers.ETag = write.ETag;
        return Results.Json(write.Product, statusCode: status);
    }
}
