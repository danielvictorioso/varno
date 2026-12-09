using Stripe;
using Store.Api.Domain;
using Store.Api.Infrastructure;

namespace Store.Api.Features.Payments;

public sealed record PaymentInit(string Provider, string? ClientSecret, string? PaymentIntentId, string? PublishableKey);

public interface IPaymentGateway
{
    string Provider { get; }

    string? PublishableKey { get; }

    /// <summary>Creates (or, for the same order, re-reads) the payment. Throws ApiException payments_unavailable on failure.</summary>
    Task<PaymentInit> CreateAsync(Order order, CancellationToken ct);
}

public sealed class FakePaymentGateway : IPaymentGateway
{
    public string Provider => "fake";

    public string? PublishableKey => null;

    public Task<PaymentInit> CreateAsync(Order order, CancellationToken ct) =>
        Task.FromResult(new PaymentInit(Provider, null, null, null));
}

public sealed class StripePaymentGateway(IConfiguration config, ILogger<StripePaymentGateway> logger) : IPaymentGateway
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
            var service = new PaymentIntentService(new StripeClient(secret));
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

    private static string? NullIfEmpty(string? value) => string.IsNullOrWhiteSpace(value) ? null : value;
}
