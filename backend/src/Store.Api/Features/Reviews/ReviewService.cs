using System.Globalization;
using Microsoft.EntityFrameworkCore;
using Npgsql;
using Store.Api.Data;
using Store.Api.Domain;
using Store.Api.Infrastructure;

namespace Store.Api.Features.Reviews;

public interface IReviewService
{
    Task<ReviewListDto> ListAsync(string slug, Guid? userId, string? sort, string? cursor, int? limit, CancellationToken ct);

    Task<ReviewDto> CreateAsync(string slug, Guid userId, CreateReviewRequest request, CancellationToken ct);
}

public static class ReviewAggregates
{
    /// <summary>Recomputes rating_avg (2 decimals) and rating_count from published reviews. Call under the product row lock.</summary>
    public static Task RecomputeAsync(StoreDbContext db, Guid productId, CancellationToken ct) =>
        db.Database.ExecuteSqlInterpolatedAsync(
            $"""
             UPDATE products SET
               rating_avg = coalesce((SELECT round(avg(rating)::numeric, 2) FROM reviews WHERE product_id = {productId} AND status = 'published'), 0),
               rating_count = (SELECT count(*) FROM reviews WHERE product_id = {productId} AND status = 'published'),
               updated_at = now()
             WHERE id = {productId}
             """, ct);

    public static Task LockProductAsync(StoreDbContext db, Guid productId, CancellationToken ct) =>
        db.Database.ExecuteSqlInterpolatedAsync($"SELECT 1 FROM products WHERE id = {productId} FOR UPDATE", ct);
}

public sealed class ReviewService(StoreDbContext db) : IReviewService
{
    private static readonly string[] PaidStatuses = [OrderStatus.Paid, OrderStatus.Fulfilled, OrderStatus.Shipped, OrderStatus.Delivered];
    private static readonly string[] Sorts = ["newest", "rating_desc", "rating_asc"];

    public async Task<ReviewListDto> ListAsync(string slug, Guid? userId, string? sort, string? cursor, int? limit, CancellationToken ct)
    {
        var take = Cursor.Limit(limit);
        sort ??= "newest";
        if (!Sorts.Contains(sort))
        {
            throw new ApiException(ProblemCodes.ValidationFailed, "sort is not valid.", [new ProblemError("sort", "must be newest, rating_desc or rating_asc")]);
        }

        var productId = await db.Products.AsNoTracking().Where(p => p.Slug == slug && p.Status == ProductStatus.Active)
            .Select(p => (Guid?)p.Id).FirstOrDefaultAsync(ct)
            ?? throw new ApiException(ProblemCodes.NotFound, "That product does not exist.");

        var query = db.Reviews.AsNoTracking().Where(r => r.ProductId == productId && r.Status == "published");
        if (!string.IsNullOrEmpty(cursor))
        {
            var parts = Cursor.Decode(cursor, 4);
            if (parts[0] != sort || !int.TryParse(parts[1], NumberStyles.Integer, CultureInfo.InvariantCulture, out var rating)
                || !long.TryParse(parts[2], NumberStyles.Integer, CultureInfo.InvariantCulture, out var ticks) || !Guid.TryParse(parts[3], out var id))
            {
                throw new ApiException(ProblemCodes.ValidationFailed, "The cursor is not valid.", [new ProblemError("cursor", "is not valid")]);
            }

            var created = new DateTimeOffset(ticks, TimeSpan.Zero);
            var r16 = (short)rating;
            query = sort switch
            {
                "newest" => query.Where(r => r.CreatedAt < created || (r.CreatedAt == created && r.Id.CompareTo(id) < 0)),
                "rating_desc" => query.Where(r => r.Rating < r16 || (r.Rating == r16 && (r.CreatedAt < created || (r.CreatedAt == created && r.Id.CompareTo(id) < 0)))),
                _ => query.Where(r => r.Rating > r16 || (r.Rating == r16 && (r.CreatedAt < created || (r.CreatedAt == created && r.Id.CompareTo(id) < 0)))),
            };
        }

        var ordered = sort switch
        {
            "newest" => query.OrderByDescending(r => r.CreatedAt).ThenByDescending(r => r.Id),
            "rating_desc" => query.OrderByDescending(r => r.Rating).ThenByDescending(r => r.CreatedAt).ThenByDescending(r => r.Id),
            _ => query.OrderBy(r => r.Rating).ThenByDescending(r => r.CreatedAt).ThenByDescending(r => r.Id),
        };
        var rows = await ordered.Take(take + 1)
            .Select(r => new { r.Id, r.Rating, r.Title, r.Body, Author = r.User.DisplayName, r.CreatedAt })
            .ToListAsync(ct);

        var items = rows.Take(take).Select(r => new ReviewDto(r.Id, r.Rating, r.Title, r.Body, r.Author, r.CreatedAt)).ToList();
        string? next = null;
        if (rows.Count > take)
        {
            var last = rows[take - 1];
            next = Cursor.Encode(sort, last.Rating.ToString(CultureInfo.InvariantCulture),
                last.CreatedAt.UtcTicks.ToString(CultureInfo.InvariantCulture), last.Id.ToString());
        }

        var counts = await db.Reviews.AsNoTracking().Where(r => r.ProductId == productId && r.Status == "published")
            .GroupBy(r => r.Rating).Select(g => new { Rating = (int)g.Key, N = g.Count() }).ToListAsync(ct);
        var distribution = Enumerable.Range(1, 5).ToDictionary(n => n.ToString(CultureInfo.InvariantCulture), n => counts.FirstOrDefault(c => c.Rating == n)?.N ?? 0);
        var count = distribution.Values.Sum();
        var avg = count == 0 ? 0m : Math.Round(counts.Sum(c => (decimal)c.Rating * c.N) / count, 2, MidpointRounding.AwayFromZero);

        return new ReviewListDto(items, next, new ReviewSummary(avg, count, distribution), await ViewerAsync(productId, userId, ct));
    }

    private async Task<ReviewViewer> ViewerAsync(Guid productId, Guid? userId, CancellationToken ct)
    {
        if (userId is null)
        {
            return new ReviewViewer(false, "not_signed_in");
        }

        if (await db.Reviews.AnyAsync(r => r.ProductId == productId && r.UserId == userId, ct))
        {
            return new ReviewViewer(false, "review_exists");
        }

        return await IsVerifiedBuyerAsync(productId, userId.Value, ct)
            ? new ReviewViewer(true, null)
            : new ReviewViewer(false, "not_verified_buyer");
    }

    private Task<bool> IsVerifiedBuyerAsync(Guid productId, Guid userId, CancellationToken ct) =>
        db.Orders.AsNoTracking().AnyAsync(o => o.UserId == userId && PaidStatuses.Contains(o.Status)
            && o.Items.Any(i => i.ProductId == productId), ct);

    public async Task<ReviewDto> CreateAsync(string slug, Guid userId, CreateReviewRequest request, CancellationToken ct)
    {
        var title = request.Title?.Trim();
        var body = request.Body?.Trim();
        new Validator()
            .Require(request.Rating is >= 1 and <= 5, "rating", "must be between 1 and 5")
            .Require(title is { Length: >= 3 and <= 80 }, "title", "must be 3-80 characters")
            .Require(body is { Length: >= 20 and <= 2000 }, "body", "must be 20-2000 characters")
            .ThrowIfInvalid();

        var productId = await db.Products.AsNoTracking().Where(p => p.Slug == slug && p.Status == ProductStatus.Active)
            .Select(p => (Guid?)p.Id).FirstOrDefaultAsync(ct)
            ?? throw new ApiException(ProblemCodes.NotFound, "That product does not exist.");

        if (!await IsVerifiedBuyerAsync(productId, userId, ct))
        {
            throw new ApiException(ProblemCodes.NotVerifiedBuyer, "Only customers who bought this product can review it.");
        }

        var author = await db.Users.AsNoTracking().Where(u => u.Id == userId).Select(u => u.DisplayName).FirstAsync(ct);
        await using var tx = await db.Database.BeginTransactionAsync(ct);
        await ReviewAggregates.LockProductAsync(db, productId, ct);
        if (await db.Reviews.AnyAsync(r => r.ProductId == productId && r.UserId == userId, ct))
        {
            throw new ApiException(ProblemCodes.ReviewExists, "You already reviewed this product.");
        }

        var review = new Review { ProductId = productId, UserId = userId, Rating = (short)request.Rating!.Value, Title = title!, Body = body! };
        db.Reviews.Add(review);
        try
        {
            await db.SaveChangesAsync(ct);
        }
        catch (DbUpdateException ex) when (ex.InnerException is PostgresException { SqlState: PostgresErrorCodes.UniqueViolation })
        {
            throw new ApiException(ProblemCodes.ReviewExists, "You already reviewed this product.");
        }

        await ReviewAggregates.RecomputeAsync(db, productId, ct);
        await tx.CommitAsync(ct);
        return new ReviewDto(review.Id, review.Rating, review.Title, review.Body, author, review.CreatedAt);
    }
}
