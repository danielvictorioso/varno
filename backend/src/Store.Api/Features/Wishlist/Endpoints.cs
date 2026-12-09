using System.Security.Claims;

namespace Store.Api.Features.Wishlist;

public static class WishlistEndpoints
{
    public static IEndpointRouteBuilder MapWishlist(this IEndpointRouteBuilder app)
    {
        var group = app.MapGroup("/api/v1/wishlist").RequireAuthorization();
        group.MapGet("", async (HttpContext http, IWishlistService wishlist, CancellationToken ct) =>
            Results.Ok(await wishlist.ListAsync(UserId(http), ct)));
        group.MapGet("/ids", async (HttpContext http, IWishlistService wishlist, CancellationToken ct) =>
            Results.Ok(await wishlist.IdsAsync(UserId(http), ct)));
        group.MapPut("/{productId:guid}", async (HttpContext http, Guid productId, IWishlistService wishlist, CancellationToken ct) =>
        {
            await wishlist.AddAsync(UserId(http), productId, ct);
            return Results.NoContent();
        });
        group.MapDelete("/{productId:guid}", async (HttpContext http, Guid productId, IWishlistService wishlist, CancellationToken ct) =>
        {
            await wishlist.RemoveAsync(UserId(http), productId, ct);
            return Results.NoContent();
        });
        return app;
    }

    internal static Guid UserId(HttpContext http) => Guid.Parse(http.User.FindFirstValue(ClaimTypes.NameIdentifier)!);
}
