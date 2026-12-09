using System.Security.Claims;

namespace Store.Api.Features.Reviews;

public static class ReviewEndpoints
{
    public static IEndpointRouteBuilder MapReviews(this IEndpointRouteBuilder app)
    {
        var group = app.MapGroup("/api/v1/products/{slug}/reviews");
        group.MapGet("", async (HttpContext http, string slug, string? sort, string? cursor, int? limit, IReviewService reviews, CancellationToken ct) =>
            Results.Ok(await reviews.ListAsync(slug, UserId(http), sort, cursor, limit, ct)));
        group.MapPost("", async (HttpContext http, string slug, CreateReviewRequest request, IReviewService reviews, CancellationToken ct) =>
            Results.Json(await reviews.CreateAsync(slug, UserId(http)!.Value, request, ct), statusCode: StatusCodes.Status201Created))
            .RequireAuthorization();
        return app;
    }

    private static Guid? UserId(HttpContext http) =>
        Guid.TryParse(http.User.FindFirstValue(ClaimTypes.NameIdentifier), out var id) ? id : null;
}
