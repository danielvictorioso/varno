using Store.Api.Features.Care;
using Store.Api.Features.Wishlist;
using Store.Api.Infrastructure;

namespace Store.Api.Features.Returns;

public static class ReturnEndpoints
{
    public static IEndpointRouteBuilder MapReturns(this IEndpointRouteBuilder app)
    {
        app.MapPost("/api/v1/orders/{number}/returns", async (HttpContext http, string number, CreateReturnRequest request, IReturnService returns, CancellationToken ct) =>
                Results.Json(await returns.CreateAsync(WishlistEndpoints.UserId(http), number, request, ct), statusCode: StatusCodes.Status201Created))
            .RequireAuthorization()
            .AddEndpointFilter<IdempotencyFilter>();

        var group = app.MapGroup("/api/v1/returns").RequireAuthorization();
        group.MapGet("", async (HttpContext http, string? cursor, int? limit, IReturnService returns, CancellationToken ct) =>
            Results.Ok(await returns.ListAsync(WishlistEndpoints.UserId(http), cursor, limit, ct)));
        group.MapGet("/{number}", async (HttpContext http, string number, IReturnService returns, CancellationToken ct) =>
            Results.Ok(await returns.GetAsync(WishlistEndpoints.UserId(http), number, ct)));
        group.MapPost("/{number}/cancel", async (HttpContext http, string number, IReturnService returns, CancellationToken ct) =>
            Results.Ok(await returns.CancelAsync(WishlistEndpoints.UserId(http), number, ct)));
        return app;
    }
}
