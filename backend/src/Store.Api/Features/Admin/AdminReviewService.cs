using System.Globalization;
using Microsoft.EntityFrameworkCore;
using Store.Api.Data;
using Store.Api.Features.Reviews;
using Store.Api.Infrastructure;

namespace Store.Api.Features.Admin;

public interface IAdminReviewService
{
    Task<Page<AdminReviewDto>> ListAsync(string? status, string? cursor, int? limit, CancellationToken ct);

    Task<AdminReviewDto> SetStatusAsync(Guid id, ReviewStatusRequest request, CancellationToken ct);
}

public sealed class AdminReviewService(StoreDbContext db, IAuditLog audit) : IAdminReviewService
{
    private static readonly string[] Statuses = ["published", "hidden"];

    public async Task<Page<AdminReviewDto>> ListAsync(string? status, string? cursor, int? limit, CancellationToken ct)
    {
        var take = Cursor.Limit(limit);
        if (status is not null && !Statuses.Contains(status))
        {
            throw new ApiException(ProblemCodes.ValidationFailed, "status is not valid.", [new ProblemError("status", "must be published or hidden")]);
        }

        var query = db.Reviews.AsNoTracking().AsQueryable();
        if (status is not null)
        {
            query = query.Where(r => r.Status == status);
        }

        if (!string.IsNullOrEmpty(cursor))
        {
            var parts = Cursor.Decode(cursor, 2);
            if (!long.TryParse(parts[0], NumberStyles.Integer, CultureInfo.InvariantCulture, out var ticks) || !Guid.TryParse(parts[1], out var id))
            {
                throw new ApiException(ProblemCodes.ValidationFailed, "The cursor is not valid.", [new ProblemError("cursor", "is not valid")]);
            }

            var created = new DateTimeOffset(ticks, TimeSpan.Zero);
            query = query.Where(r => r.CreatedAt < created || (r.CreatedAt == created && r.Id.CompareTo(id) < 0));
        }

        var rows = await query.OrderByDescending(r => r.CreatedAt).ThenByDescending(r => r.Id).Take(take + 1)
            .Select(r => new AdminReviewDto(r.Id, r.Rating, r.Title, r.Body, r.User.DisplayName, r.CreatedAt, r.Status, r.Product.Slug, r.Product.Name))
            .ToListAsync(ct);
        string? next = null;
        if (rows.Count > take)
        {
            var last = rows[take - 1];
            next = Cursor.Encode(last.CreatedAt.UtcTicks.ToString(CultureInfo.InvariantCulture), last.Id.ToString());
        }

        return new Page<AdminReviewDto>(rows.Take(take).ToList(), next);
    }

    public async Task<AdminReviewDto> SetStatusAsync(Guid id, ReviewStatusRequest request, CancellationToken ct)
    {
        new Validator().Require(request.Status is not null && Statuses.Contains(request.Status), "status", "must be published or hidden").ThrowIfInvalid();
        var found = await db.Reviews.AsNoTracking().Where(r => r.Id == id).Select(r => new { r.ProductId, r.Status }).FirstOrDefaultAsync(ct)
            ?? throw new ApiException(ProblemCodes.NotFound, "That review does not exist.");
        var productId = found.ProductId;
        var oldStatus = found.Status;

        await using var tx = await db.Database.BeginTransactionAsync(ct);
        await ReviewAggregates.LockProductAsync(db, productId, ct);
        var status = request.Status!;
        await db.Database.ExecuteSqlInterpolatedAsync($"UPDATE reviews SET status = {status} WHERE id = {id}", ct);
        await ReviewAggregates.RecomputeAsync(db, productId, ct);
        await audit.WriteAsync("review.moderate", "review", id.ToString(), $"Review set to {status} (was {oldStatus})",
            new Dictionary<string, object?[]> { ["status"] = [oldStatus, status] }, ct);
        await tx.CommitAsync(ct);

        return await db.Reviews.AsNoTracking().Where(r => r.Id == id)
            .Select(r => new AdminReviewDto(r.Id, r.Rating, r.Title, r.Body, r.User.DisplayName, r.CreatedAt, r.Status, r.Product.Slug, r.Product.Name))
            .FirstAsync(ct);
    }
}
