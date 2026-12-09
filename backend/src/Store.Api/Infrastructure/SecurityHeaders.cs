namespace Store.Api.Infrastructure;

/// <summary>
/// Headers every API response carries. The API only serves JSON, so its CSP forbids everything and frame embedding;
/// the browser-facing policy for the SPA (Stripe, WebGL) lives in nginx. HSTS is sent outside Development, and admin
/// responses are never cached.
/// </summary>
public sealed class SecurityHeadersMiddleware(RequestDelegate next, IHostEnvironment env)
{
    private readonly bool _hsts = !env.IsDevelopment();

    public Task InvokeAsync(HttpContext http)
    {
        http.Response.OnStarting(() =>
        {
            var headers = http.Response.Headers;
            headers["X-Content-Type-Options"] = "nosniff";
            headers["Referrer-Policy"] = "strict-origin-when-cross-origin";
            headers["Content-Security-Policy"] = "default-src 'none'; frame-ancestors 'none'";
            if (_hsts)
            {
                headers["Strict-Transport-Security"] = "max-age=31536000; includeSubDomains";
            }

            if (http.Request.Path.StartsWithSegments("/api/v1/admin"))
            {
                headers.CacheControl = "no-store";
            }

            return Task.CompletedTask;
        });
        return next(http);
    }
}
