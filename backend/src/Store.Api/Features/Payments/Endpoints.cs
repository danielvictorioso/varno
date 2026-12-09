using Microsoft.EntityFrameworkCore;
using Stripe;
using Store.Api.Data;
using Store.Api.Domain;
using Store.Api.Features.Orders;
using Store.Api.Infrastructure;

namespace Store.Api.Features.Payments;

public static class PaymentEndpoints
{
    public static IEndpointRouteBuilder MapPayments(this IEndpointRouteBuilder app)
    {
        var group = app.MapGroup("/api/v1");
        group.MapGet("/payments/config", (IPaymentGateway gateway) => Results.Ok(new PaymentConfigDto(gateway.Provider, gateway.PublishableKey)));
        group.MapPost("/payments/fake/{orderId:guid}", FakePay);
        group.MapPost("/webhooks/stripe", StripeWebhook);
        return app;
    }

    private static async Task<IResult> FakePay(
        Guid orderId, FakePayRequest request, IPaymentGateway gateway, StoreDbContext db,
        IOrderPaymentService payments, IOrderQueryService orders, CancellationToken ct)
    {
        if (gateway.Provider != "fake")
        {
            throw new ApiException(ProblemCodes.NotFound, "Not found.");
        }

        var order = await db.Orders.AsNoTracking().FirstOrDefaultAsync(o => o.Id == orderId, ct);
        if (order is null || string.IsNullOrEmpty(request.AccessToken) || !Tokens.FixedEquals(order.AccessToken, request.AccessToken))
        {
            throw new ApiException(ProblemCodes.NotFound, "That order does not exist.");
        }

        if (order.Status == OrderStatus.Paid)
        {
            return Results.Ok(await orders.GetByIdAsync(orderId, ct));
        }

        if (order.Status != OrderStatus.PendingPayment || DateTimeOffset.UtcNow > order.ReservationExpiresAt)
        {
            throw new ApiException(ProblemCodes.ReservationExpired, "The reservation for this order expired.");
        }

        var card = (request.CardNumber ?? string.Empty).Replace(" ", string.Empty, StringComparison.Ordinal);
        if (card != "4242424242424242")
        {
            throw new ApiException(ProblemCodes.PaymentDeclined, "Your card was declined.");
        }

        if (!await payments.MarkPaidAsync(orderId, null, ct))
        {
            var current = await db.Orders.AsNoTracking().Where(o => o.Id == orderId).Select(o => o.Status).FirstAsync(ct);
            if (current != OrderStatus.Paid)
            {
                throw new ApiException(ProblemCodes.ReservationExpired, "The reservation for this order expired.");
            }
        }

        return Results.Ok(await orders.GetByIdAsync(orderId, ct));
    }

    private static async Task<IResult> StripeWebhook(HttpContext http, IConfiguration config, StoreDbContext db, IOrderPaymentService payments, ILogger<WebhookLog> logger, CancellationToken ct)
    {
        using var reader = new StreamReader(http.Request.Body);
        var payload = await reader.ReadToEndAsync(ct);
        var secret = config["Stripe:WebhookSecret"];
        Event stripeEvent;
        try
        {
            if (string.IsNullOrWhiteSpace(secret))
            {
                throw new StripeException("Webhook secret is not configured.");
            }

            stripeEvent = EventUtility.ConstructEvent(payload, http.Request.Headers["Stripe-Signature"], secret, throwOnApiVersionMismatch: false);
        }
        catch (Exception ex) when (ex is not OperationCanceledException)
        {
            throw new ApiException(ProblemCodes.ValidationFailed, "The Stripe signature is not valid.", [new ProblemError("Stripe-Signature", "is not valid")]);
        }

        await using var tx = await db.Database.BeginTransactionAsync(ct);
        var claimed = await db.Database.ExecuteSqlInterpolatedAsync(
            $"INSERT INTO stripe_events (id, type, processed_at) VALUES ({stripeEvent.Id}, {stripeEvent.Type}, now()) ON CONFLICT DO NOTHING", ct);
        if (claimed == 1 && stripeEvent.Type == "payment_intent.succeeded" && stripeEvent.Data.Object is PaymentIntent intent
            && intent.Metadata.TryGetValue("order_id", out var raw) && Guid.TryParse(raw, out var orderId))
        {
            if (!await payments.MarkPaidAsync(orderId, intent.Id, ct))
            {
                logger.LogWarning("payment_intent.succeeded for order {OrderId} that is no longer pending", orderId);
            }
        }

        await tx.CommitAsync(ct);
        return Results.Ok(new { received = true });
    }

    public sealed class WebhookLog;
}
