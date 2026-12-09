namespace Store.Api.Infrastructure;

/// <summary>Mutating /api/v1 requests must carry X-Requested-With: store (the Stripe webhook is exempt).</summary>
public sealed class CsrfMiddleware(RequestDelegate next)
{
    private const string WebhookPath = "/api/v1/webhooks/stripe";

    public Task InvokeAsync(HttpContext http)
    {
        var request = http.Request;
        var safe = HttpMethods.IsGet(request.Method) || HttpMethods.IsHead(request.Method) || HttpMethods.IsOptions(request.Method);
        if (!safe
            && request.Path.StartsWithSegments("/api/v1")
            && !request.Path.Equals(WebhookPath, StringComparison.OrdinalIgnoreCase)
            && !string.Equals(request.Headers["X-Requested-With"], "store", StringComparison.Ordinal))
        {
            return ProblemFactory.WriteAsync(http, ProblemCodes.CsrfFailed, "Send the X-Requested-With: store header.");
        }

        return next(http);
    }
}
