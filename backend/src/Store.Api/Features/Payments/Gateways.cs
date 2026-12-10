using Stripe;
using Store.Api.Domain;
using Store.Api.Infrastructure;

namespace Store.Api.Features.Payments;

public sealed record PaymentInit(string Provider, string? ClientSecret, string? PaymentIntentId, string? PublishableKey);

/// <summary>Outcome of a gateway refund: <c>Status</c> is <c>succeeded</c> or <c>pending</c>.</summary>
public sealed record RefundResult(string? ProviderRef, string Status);

public interface IPaymentGateway
{
    string Provider { get; }

    string? PublishableKey { get; }

    /// <summary>Creates (or, for the same order, re-reads) the payment. Throws ApiException payments_unavailable on failure.</summary>
    Task<PaymentInit> CreateAsync(Order order, CancellationToken ct);

    /// <summary>Refunds part of the order's payment. Throws ApiException refund_failed when the provider refuses.</summary>
    Task<RefundResult> RefundAsync(Order order, int amountCents, Guid refundId, CancellationToken ct);
}

public sealed class FakePaymentGateway : IPaymentGateway
{
    public string Provider => "fake";

    public string? PublishableKey => null;

    public Task<PaymentInit> CreateAsync(Order order, CancellationToken ct) =>
        Task.FromResult(new PaymentInit(Provider, null, null, null));

    public Task<RefundResult> RefundAsync(Order order, int amountCents, Guid refundId, CancellationToken ct) =>
        Task.FromResult(new RefundResult(null, "succeeded"));
}

/// <summary>The optional <paramref name="http"/> is the test seam: a handler that stands in for api.stripe.com.</summary>
public sealed class StripePaymentGateway(IConfiguration config, ILogger<StripePaymentGateway> logger, HttpClient? http = null) : IPaymentGateway
{
    public string Provider => "stripe";

    public string? PublishableKey => NullIfEmpty(config["Stripe:PublishableKey"]);

    public async Task<PaymentInit> CreateAsync(Order order, CancellationToken ct)
    {
        var secret = NullIfEmpty(config["Stripe:SecretKey"]);
        if (secret is null)
        {
            throw new ApiException(ProblemCodes.PaymentsUnavailable, "Stripe is not configured.");
        }

        try
        {
            var service = new PaymentIntentService(Client(secret));
            var intent = await service.CreateAsync(
                new PaymentIntentCreateOptions
                {
                    Amount = order.TotalCents,
                    Currency = "usd",
                    AutomaticPaymentMethods = new PaymentIntentAutomaticPaymentMethodsOptions { Enabled = true },
                    Metadata = new Dictionary<string, string> { ["order_id"] = order.Id.ToString(), ["order_number"] = order.Number },
                },
                new RequestOptions { IdempotencyKey = order.Id.ToString() },
                ct);
            return new PaymentInit(Provider, intent.ClientSecret, intent.Id, PublishableKey);
        }
        catch (StripeException ex)
        {
            logger.LogError(ex, "Stripe PaymentIntent creation failed for order {OrderId}", order.Id);
            throw new ApiException(ProblemCodes.PaymentsUnavailable, "The payment provider could not be reached.");
        }
    }

    public async Task<RefundResult> RefundAsync(Order order, int amountCents, Guid refundId, CancellationToken ct)
    {
        var secret = NullIfEmpty(config["Stripe:SecretKey"]);
        if (secret is null || string.IsNullOrEmpty(order.PaymentIntentId))
        {
            throw new ApiException(ProblemCodes.RefundFailed, secret is null ? "Stripe is not configured." : "This order has no card payment to refund.");
        }

        try
        {
            var refund = await new RefundService(Client(secret)).CreateAsync(
                new RefundCreateOptions
                {
                    PaymentIntent = order.PaymentIntentId,
                    Amount = amountCents,
                    Metadata = new Dictionary<string, string> { ["order_id"] = order.Id.ToString(), ["refund_id"] = refundId.ToString() },
                },
                new RequestOptions { IdempotencyKey = "refund-" + refundId },
                ct);
            if (refund.Status is "failed" or "canceled")
            {
                throw new ApiException(ProblemCodes.RefundFailed, "The payment provider refused the refund.");
            }

            return new RefundResult(refund.Id, refund.Status == "pending" ? "pending" : "succeeded");
        }
        catch (StripeException ex)
        {
            logger.LogError(ex, "Stripe refund failed for order {OrderId}", order.Id);
            throw new ApiException(ProblemCodes.RefundFailed, "The payment provider refused the refund.");
        }
    }

    private StripeClient Client(string secret) => http is null ? new StripeClient(secret) : new StripeClient(secret, httpClient: new SystemNetHttpClient(http));

    private static string? NullIfEmpty(string? value) => string.IsNullOrWhiteSpace(value) ? null : value;
}
