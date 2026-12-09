using System.Security.Claims;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Store.Api.Data;
using Store.Api.Features.Cart;

namespace Store.Api.Infrastructure;

/// <summary>Marker for request bodies covered by the idempotency filter; the hash uses their canonical JSON.</summary>
public interface IIdempotentRequest;

/// <summary>
/// Endpoint filter for POST /checkout: claims (scope, key) with INSERT ... ON CONFLICT DO NOTHING,
/// replays stored 2xx/4xx responses and releases the key on 5xx or failure so the client can retry.
/// </summary>
public sealed class IdempotencyFilter(IServiceScopeFactory scopes, ILogger<IdempotencyFilter> logger) : IEndpointFilter
{
    public const string HeaderName = "Idempotency-Key";

    public async ValueTask<object?> InvokeAsync(EndpointFilterInvocationContext context, EndpointFilterDelegate next)
    {
        var http = context.HttpContext;
        var ct = http.RequestAborted;

        var key = http.Request.Headers[HeaderName].ToString();
        if (!Guid.TryParse(key, out _) || key.Length > 80)
        {
            return new ApiProblem(ProblemCodes.ValidationFailed, "Send a UUID in the Idempotency-Key header.",
                [new ProblemError(HeaderName, "is required and must be a UUID")]);
        }

        var scope = ScopeOf(http);
        var request = context.Arguments.OfType<IIdempotentRequest>().FirstOrDefault();
        var body = request is null ? string.Empty : JsonSerializer.Serialize(request, request.GetType(), ProblemFactory.Json);
        var hash = Convert.ToHexStringLower(SHA256.HashData(Encoding.UTF8.GetBytes($"{http.Request.Method} {http.Request.Path}\n{body}")));

        await using (var claimScope = scopes.CreateAsyncScope())
        {
            var db = claimScope.ServiceProvider.GetRequiredService<StoreDbContext>();
            var claimed = await db.Database.ExecuteSqlInterpolatedAsync(
                $"INSERT INTO idempotency_keys (scope, key, request_hash, created_at) VALUES ({scope}, {key}, {hash}, now()) ON CONFLICT DO NOTHING", ct);
            if (claimed == 0)
            {
                var existing = await db.IdempotencyKeys.AsNoTracking().FirstOrDefaultAsync(k => k.Scope == scope && k.Key == key, ct);
                if (existing is null)
                {
                    return new ApiProblem(ProblemCodes.IdempotencyInFlight);
                }

                if (!string.Equals(existing.RequestHash.Trim(), hash, StringComparison.Ordinal))
                {
                    return new ApiProblem(ProblemCodes.IdempotencyConflict, "This Idempotency-Key was already used with a different request.");
                }

                if (existing.StatusCode is null || existing.ResponseBody is null)
                {
                    return new ApiProblem(ProblemCodes.IdempotencyInFlight);
                }

                http.Response.Headers["Idempotent-Replayed"] = "true";
                return Results.Text(existing.ResponseBody, existing.StatusCode >= 400 ? "application/problem+json" : "application/json", Encoding.UTF8, existing.StatusCode);
            }
        }

        object? result;
        try
        {
            result = await next(context);
        }
        catch (ApiException ex)
        {
            result = new ApiProblem(ex.Code, ex.Message, ex.Errors);
        }
        catch
        {
            await ReleaseAsync(scope, key);
            throw;
        }

        var (status, payload) = Describe(result, http);
        if (status is null || status >= 500)
        {
            await ReleaseAsync(scope, key);
            return result;
        }

        try
        {
            await using var saveScope = scopes.CreateAsyncScope();
            var db = saveScope.ServiceProvider.GetRequiredService<StoreDbContext>();
            var row = await db.IdempotencyKeys.FirstAsync(k => k.Scope == scope && k.Key == key, CancellationToken.None);
            row.StatusCode = status;
            row.ResponseBody = payload;
            await db.SaveChangesAsync(CancellationToken.None);
        }
        catch (Exception ex)
        {
            logger.LogError(ex, "Could not store idempotent response for key {Key}", key);
            await ReleaseAsync(scope, key);
        }

        return result;
    }

    private static (int? Status, string? Body) Describe(object? result, HttpContext http)
    {
        switch (result)
        {
            case ApiProblem problem:
                return (problem.Status, JsonSerializer.Serialize(problem.BodyFor(http), ProblemFactory.Json));
            case IValueHttpResult { Value: { } value } and IStatusCodeHttpResult { StatusCode: { } code }:
                return (code, JsonSerializer.Serialize(value, value.GetType(), ProblemFactory.Json));
            default:
                return (null, null);
        }
    }

    private async Task ReleaseAsync(string scope, string key)
    {
        try
        {
            await using var s = scopes.CreateAsyncScope();
            var db = s.ServiceProvider.GetRequiredService<StoreDbContext>();
            await db.IdempotencyKeys.Where(k => k.Scope == scope && k.Key == key).ExecuteDeleteAsync(CancellationToken.None);
        }
        catch (Exception ex)
        {
            logger.LogError(ex, "Could not release idempotency key {Key}", key);
        }
    }

    private static string ScopeOf(HttpContext http)
    {
        var user = http.User.FindFirstValue(ClaimTypes.NameIdentifier);
        if (!string.IsNullOrEmpty(user))
        {
            return "u:" + user;
        }

        var token = http.Request.Cookies[CartService.CookieName];
        return string.IsNullOrEmpty(token) ? "anon" : "c:" + token;
    }
}

/// <summary>Deletes idempotency keys older than 24 hours, hourly.</summary>
public sealed class IdempotencyKeySweeper(IServiceScopeFactory scopes, IConfiguration config, ILogger<IdempotencyKeySweeper> logger) : BackgroundService
{
    public async Task<int> SweepOnceAsync(CancellationToken ct = default)
    {
        await using var scope = scopes.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<StoreDbContext>();
        var cutoff = DateTimeOffset.UtcNow.AddHours(-24);
        return await db.IdempotencyKeys.Where(k => k.CreatedAt < cutoff).ExecuteDeleteAsync(ct);
    }

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        var minutes = Math.Clamp(config.GetValue("Sweepers:IdempotencyIntervalMinutes", 60), 1, 60 * 24 * 7);
        using var timer = new PeriodicTimer(TimeSpan.FromMinutes(minutes));
        try
        {
            while (await timer.WaitForNextTickAsync(stoppingToken))
            {
                try
                {
                    var count = await SweepOnceAsync(stoppingToken);
                    if (count > 0)
                    {
                        logger.LogInformation("Deleted {Count} expired idempotency keys", count);
                    }
                }
                catch (Exception ex) when (ex is not OperationCanceledException)
                {
                    logger.LogError(ex, "Idempotency sweep failed");
                }
            }
        }
        catch (OperationCanceledException)
        {
        }
    }
}
