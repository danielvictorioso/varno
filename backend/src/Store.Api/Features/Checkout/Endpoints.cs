using Store.Api.Infrastructure;

namespace Store.Api.Features.Checkout;

public static class CheckoutEndpoints
{
    public static IEndpointRouteBuilder MapCheckout(this IEndpointRouteBuilder app)
    {
        app.MapPost("/api/v1/checkout", async (CheckoutRequest request, ICheckoutService checkout, CancellationToken ct) =>
                Results.Json(await checkout.PlaceAsync(request, ct), statusCode: StatusCodes.Status201Created))
            .AddEndpointFilter<IdempotencyFilter>();
        return app;
    }
}
