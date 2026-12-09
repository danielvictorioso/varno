using System.Security.Claims;

namespace Store.Api.Features.Orders;

public static class OrderEndpoints
{
    public static IEndpointRouteBuilder MapOrders(this IEndpointRouteBuilder app)
    {
        var group = app.MapGroup("/api/v1/orders");
        group.MapGet("", async (HttpContext http, string? cursor, int? limit, IOrderQueryService orders, CancellationToken ct) =>
            Results.Ok(await orders.ListAsync(UserId(http)!.Value, cursor, limit, ct))).RequireAuthorization();
        group.MapGet("/{number}", async (HttpContext http, string number, string? t, IOrderQueryService orders, CancellationToken ct) =>
            Results.Ok(await orders.GetByNumberAsync(number, UserId(http), t, ct)));
        return app;
    }

    private static Guid? UserId(HttpContext http) =>
        Guid.TryParse(http.User.FindFirstValue(ClaimTypes.NameIdentifier), out var id) ? id : null;
}
