using Store.Api.Infrastructure;

namespace Store.Api.Features.Cart;

public static class CartEndpoints
{
    public static IEndpointRouteBuilder MapCart(this IEndpointRouteBuilder app)
    {
        var group = app.MapGroup("/api/v1/cart");
        group.MapGet("", async (ICartService carts, CancellationToken ct) => Results.Ok(await carts.GetAsync(ct)));

        var mutations = group.MapGroup("/items").RequireRateLimiting(RateLimiting.Cart);
        mutations.MapPost("", async (AddCartItemRequest request, ICartService carts, CancellationToken ct) =>
        {
            new Validator().Require(request.VariantId is { } id && id != Guid.Empty, "variantId", "is required")
                .Require(request.Quantity is not null, "quantity", "is required").ThrowIfInvalid();
            return Results.Ok(await carts.AddAsync(request.VariantId!.Value, request.Quantity!.Value, ct));
        });
        mutations.MapPatch("/{lineId:guid}", async (Guid lineId, UpdateCartItemRequest request, ICartService carts, CancellationToken ct) =>
        {
            new Validator().Require(request.Quantity is not null, "quantity", "is required").ThrowIfInvalid();
            return Results.Ok(await carts.UpdateAsync(lineId, request.Quantity!.Value, ct));
        });
        mutations.MapDelete("/{lineId:guid}", async (Guid lineId, ICartService carts, CancellationToken ct) =>
            Results.Ok(await carts.RemoveAsync(lineId, ct)));
        return app;
    }
}
