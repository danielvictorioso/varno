using System.Text.Json.Serialization;

namespace Store.Api.Features.Reviews;

public sealed record ReviewDto(
    Guid Id, int Rating, string Title, string Body, string AuthorName, DateTimeOffset CreatedAt,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] string? Status = null);

public sealed record ReviewSummary(decimal Avg, int Count, IReadOnlyDictionary<string, int> Distribution);

public sealed record ReviewViewer(bool CanReview, string? Reason);

public sealed record ReviewListDto(IReadOnlyList<ReviewDto> Items, string? NextCursor, ReviewSummary Summary, ReviewViewer Viewer);

public sealed record CreateReviewRequest(int? Rating, string? Title, string? Body);
