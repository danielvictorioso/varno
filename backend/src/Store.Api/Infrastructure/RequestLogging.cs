using System.Diagnostics;

namespace Store.Api.Infrastructure;

/// <summary>Puts traceId in the log scope and logs one line per request.</summary>
public sealed class RequestLoggingMiddleware(RequestDelegate next, ILogger<RequestLoggingMiddleware> logger)
{
    public async Task InvokeAsync(HttpContext http)
    {
        var traceId = ProblemFactory.TraceId(http);
        http.Response.Headers["X-Trace-Id"] = traceId;
        using var scope = logger.BeginScope(new Dictionary<string, object> { ["traceId"] = traceId });
        var started = Stopwatch.GetTimestamp();
        try
        {
            await next(http);
        }
        finally
        {
            var ms = Stopwatch.GetElapsedTime(started).TotalMilliseconds;
            if (http.Request.Path != "/health")
            {
                logger.LogInformation("{Method} {Path} -> {Status} in {ElapsedMs:0.0} ms",
                    http.Request.Method, http.Request.Path.Value, http.Response.StatusCode, ms);
            }
        }
    }
}
