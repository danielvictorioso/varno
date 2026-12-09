using Store.Api.Data;

namespace Store.Api.Features.Health;

public static class HealthEndpoint
{
    public static IEndpointRouteBuilder MapHealth(this IEndpointRouteBuilder app)
    {
        app.MapGet("/health", async (StoreDbContext db, CancellationToken ct) =>
        {
            bool dbOk;
            try
            {
                dbOk = await db.Database.CanConnectAsync(ct);
            }
            catch (Exception)
            {
                dbOk = false;
            }

            return dbOk
                ? Results.Json(new { status = "ok", db = "ok" })
                : Results.Json(new { status = "degraded", db = "down" }, statusCode: StatusCodes.Status503ServiceUnavailable);
        });
        return app;
    }
}
