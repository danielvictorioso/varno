using System.Threading.RateLimiting;
using Microsoft.AspNetCore.RateLimiting;

namespace Store.Api.Infrastructure;

public static class RateLimiting
{
    public const string Auth = "auth";
    public const string Cart = "cart";

    public static IServiceCollection AddStoreRateLimiting(this IServiceCollection services)
    {
        services.AddRateLimiter(o =>
        {
            o.AddPolicy(Auth, http => Partition(http, "RateLimits:AuthPerMinute", 10));
            o.AddPolicy(Cart, http => Partition(http, "RateLimits:CartPerMinute", 30));
            o.OnRejected = async (ctx, ct) =>
            {
                if (ctx.Lease.TryGetMetadata(MetadataName.RetryAfter, out var retry))
                {
                    ctx.HttpContext.Response.Headers.RetryAfter = ((int)Math.Ceiling(retry.TotalSeconds)).ToString();
                }
                else
                {
                    ctx.HttpContext.Response.Headers.RetryAfter = "60";
                }

                await ProblemFactory.WriteAsync(ctx.HttpContext, ProblemCodes.RateLimited);
            };
        });
        return services;
    }

    private static RateLimitPartition<string> Partition(HttpContext http, string configKey, int fallback)
    {
        var limit = http.RequestServices.GetRequiredService<IConfiguration>().GetValue(configKey, fallback);
        var ip = http.Connection.RemoteIpAddress?.ToString() ?? "unknown";
        return RateLimitPartition.GetFixedWindowLimiter($"{configKey}:{ip}", _ => new FixedWindowRateLimiterOptions
        {
            PermitLimit = limit,
            Window = TimeSpan.FromMinutes(1),
            QueueLimit = 0,
            AutoReplenishment = true,
        });
    }
}
