using System.Diagnostics;
using System.Text.Json;
using System.Text.Json.Serialization;

namespace Store.Api.Infrastructure;

/// <summary>One field-level error. <c>Available</c> is only set for out_of_stock.</summary>
public sealed record ProblemError(
    string Field,
    string Message,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] int? Available = null);

/// <summary>The error catalog of section 6.2 plus the generic transport codes.</summary>
public static class ProblemCodes
{
    public const string ValidationFailed = "validation_failed";
    public const string Unauthorized = "unauthorized";
    public const string InvalidCredentials = "invalid_credentials";
    public const string AccountLocked = "account_locked";
    public const string Forbidden = "forbidden";
    public const string CsrfFailed = "csrf_failed";
    public const string NotFound = "not_found";
    public const string EmailTaken = "email_taken";
    public const string IdempotencyConflict = "idempotency_conflict";
    public const string IdempotencyInFlight = "idempotency_in_flight";
    public const string OutOfStock = "out_of_stock";
    public const string PriceChanged = "price_changed";
    public const string ReviewExists = "review_exists";
    public const string ConcurrentEdit = "concurrent_edit";
    public const string InvalidStatusTransition = "invalid_status_transition";
    public const string ReservationExpired = "reservation_expired";
    public const string CartLimit = "cart_limit";
    public const string CartEmpty = "cart_empty";
    public const string NotVerifiedBuyer = "not_verified_buyer";
    public const string PaymentDeclined = "payment_declined";
    public const string RateLimited = "rate_limited";
    public const string PaymentsUnavailable = "payments_unavailable";
    public const string MethodNotAllowed = "method_not_allowed";
    public const string UnsupportedMediaType = "unsupported_media_type";
    public const string ReauthFailed = "reauth_failed";
    public const string TokenInvalid = "token_invalid";
    public const string AddressLimit = "address_limit";
    public const string WishlistLimit = "wishlist_limit";
    public const string ReturnNotAllowed = "return_not_allowed";
    public const string RefundExceeds = "refund_exceeds";
    public const string RefundFailed = "refund_failed";
    public const string LastAdmin = "last_admin";
    public const string UnsupportedMedia = "unsupported_media";
    public const string PayloadTooLarge = "payload_too_large";
    public const string InternalError = "internal_error";

    public static readonly IReadOnlyDictionary<string, (int Status, string Title)> Catalog =
        new Dictionary<string, (int, string)>
        {
            [ValidationFailed] = (400, "The request is not valid"),
            [Unauthorized] = (401, "Sign in required"),
            [InvalidCredentials] = (401, "Email or password is incorrect"),
            [AccountLocked] = (423, "Account temporarily locked"),
            [Forbidden] = (403, "You are not allowed to do this"),
            [CsrfFailed] = (403, "Missing or invalid request header"),
            [NotFound] = (404, "Not found"),
            [EmailTaken] = (409, "Email already registered"),
            [IdempotencyConflict] = (409, "Idempotency key was used with a different request"),
            [IdempotencyInFlight] = (409, "A request with this idempotency key is still running"),
            [OutOfStock] = (409, "Not enough stock"),
            [PriceChanged] = (409, "A price changed"),
            [ReviewExists] = (409, "You already reviewed this product"),
            [ConcurrentEdit] = (409, "Someone saved this first"),
            [InvalidStatusTransition] = (409, "That status change is not allowed"),
            [ReservationExpired] = (410, "The reservation expired"),
            [CartLimit] = (422, "Cart limit exceeded"),
            [CartEmpty] = (422, "Your cart is empty"),
            [NotVerifiedBuyer] = (403, "Only verified buyers can review"),
            [PaymentDeclined] = (402, "Payment declined"),
            [RateLimited] = (429, "Too many requests"),
            [PaymentsUnavailable] = (503, "Payments are unavailable"),
            [MethodNotAllowed] = (405, "Method not allowed"),
            [UnsupportedMediaType] = (415, "Unsupported media type"),
            [ReauthFailed] = (403, "Current password is incorrect"),
            [TokenInvalid] = (400, "That link is invalid or expired"),
            [AddressLimit] = (422, "Address limit reached"),
            [WishlistLimit] = (422, "Wishlist limit reached"),
            [ReturnNotAllowed] = (409, "A return is not allowed"),
            [RefundExceeds] = (409, "Refund is above what is left to refund"),
            [RefundFailed] = (502, "The payment provider refused the refund"),
            [LastAdmin] = (409, "There must be at least one admin"),
            [UnsupportedMedia] = (415, "Unsupported image"),
            [PayloadTooLarge] = (413, "Upload is too large"),
            [InternalError] = (500, "Something went wrong"),
        };

    public static string ForStatus(int status) => status switch
    {
        400 => ValidationFailed,
        401 => Unauthorized,
        403 => Forbidden,
        404 => NotFound,
        405 => MethodNotAllowed,
        415 => UnsupportedMediaType,
        413 => PayloadTooLarge,
        429 => RateLimited,
        >= 500 => InternalError,
        _ => ValidationFailed,
    };
}

/// <summary>Thrown anywhere in a request to produce the matching problem response.</summary>
public sealed class ApiException(string code, string? detail = null, IReadOnlyList<ProblemError>? errors = null, int? status = null)
    : Exception(detail ?? ProblemCodes.Catalog[code].Title)
{
    public string Code { get; } = code;
    public IReadOnlyList<ProblemError>? Errors { get; } = errors;

    /// <summary>Overrides the catalog status (validation_failed is 409 for a duplicate slug or sku).</summary>
    public int? Status { get; } = status;
}

public static class ProblemFactory
{
    public static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web)
    {
        DefaultIgnoreCondition = JsonIgnoreCondition.Never,
    };

    public static string TraceId(HttpContext http) => Activity.Current?.Id ?? http.TraceIdentifier;

    public static Dictionary<string, object?> Body(HttpContext http, string code, string? detail = null, IReadOnlyList<ProblemError>? errors = null, int? statusOverride = null)
    {
        var (catalogStatus, title) = ProblemCodes.Catalog[code];
        var status = statusOverride ?? catalogStatus;
        return new Dictionary<string, object?>
        {
            ["type"] = $"https://store.local/problems/{code}",
            ["title"] = title,
            ["status"] = status,
            ["detail"] = detail ?? title,
            ["instance"] = http.Request.Path.Value,
            ["code"] = code,
            ["traceId"] = TraceId(http),
            ["errors"] = errors ?? [],
        };
    }

    public static Task WriteAsync(HttpContext http, string code, string? detail = null, IReadOnlyList<ProblemError>? errors = null, int? statusOverride = null)
    {
        http.Response.StatusCode = statusOverride ?? ProblemCodes.Catalog[code].Status;
        http.Response.ContentType = "application/problem+json";
        return http.Response.WriteAsync(JsonSerializer.Serialize(Body(http, code, detail, errors, statusOverride), Json), http.RequestAborted);
    }
}

/// <summary>Result form of a problem; also exposes status and body for the idempotency filter.</summary>
public sealed class ApiProblem(string code, string? detail = null, IReadOnlyList<ProblemError>? errors = null) : IResult
{
    public string Code { get; } = code;
    public int Status => ProblemCodes.Catalog[Code].Status;

    public Task ExecuteAsync(HttpContext httpContext) => ProblemFactory.WriteAsync(httpContext, Code, detail, errors);

    public Dictionary<string, object?> BodyFor(HttpContext http) => ProblemFactory.Body(http, Code, detail, errors);
}

/// <summary>Turns every failure into a catalog problem and logs unhandled ones without leaking details.</summary>
public sealed class ProblemMiddleware(RequestDelegate next, ILogger<ProblemMiddleware> logger)
{
    public async Task InvokeAsync(HttpContext http)
    {
        try
        {
            await next(http);
        }
        catch (OperationCanceledException) when (http.RequestAborted.IsCancellationRequested)
        {
            http.Response.StatusCode = 499;
        }
        catch (Exception ex)
        {
            if (http.Response.HasStarted)
            {
                throw;
            }

            http.Response.Clear();
            switch (ex)
            {
                case ApiException api:
                    await ProblemFactory.WriteAsync(http, api.Code, api.Message, api.Errors, api.Status);
                    break;
                case BadHttpRequestException bad:
                    var code = bad.StatusCode switch
                    {
                        415 => ProblemCodes.UnsupportedMediaType,
                        413 => ProblemCodes.PayloadTooLarge,
                        _ => ProblemCodes.ValidationFailed,
                    };
                    await ProblemFactory.WriteAsync(http, code, "The request body or parameters could not be read.",
                        [new ProblemError("body", "is missing or not valid JSON")]);
                    break;
                default:
                    logger.LogError(ex, "Unhandled exception");
                    await ProblemFactory.WriteAsync(http, ProblemCodes.InternalError);
                    break;
            }
        }
    }
}

public static class ProblemSetup
{
    public static WebApplication UseStoreProblems(this WebApplication app)
    {
        app.UseMiddleware<ProblemMiddleware>();
        app.UseStatusCodePages(async ctx =>
        {
            var status = ctx.HttpContext.Response.StatusCode;
            var code = ProblemCodes.ForStatus(status);
            var (_, title) = ProblemCodes.Catalog[code];
            ctx.HttpContext.Response.ContentType = "application/problem+json";
            var body = ProblemFactory.Body(ctx.HttpContext, code);
            body["status"] = status;
            await ctx.HttpContext.Response.WriteAsync(JsonSerializer.Serialize(body, ProblemFactory.Json));
        });
        return app;
    }
}
