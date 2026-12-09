using Microsoft.EntityFrameworkCore;
using Store.Api.Data;
using Store.Api.Domain;
using Store.Api.Features.Care;
using Store.Api.Features.Returns;
using Store.Api.Infrastructure;
using Store.Api.Infrastructure.Email;

namespace Store.Api.Features.Admin;

public interface IAdminReturnService
{
    Task<Page<AdminReturnDto>> ListAsync(string? status, string? cursor, int? limit, CancellationToken ct);

    Task<AdminReturnDto> GetAsync(Guid id, CancellationToken ct);

    Task<AdminReturnDto> SetStatusAsync(Guid id, ReturnStatusRequest request, CancellationToken ct);
}

public sealed class AdminReturnService(StoreDbContext db, IEmailOutbox outbox, IAuditLog audit) : IAdminReturnService
{
    private static readonly string[] Targets = [ReturnStatus.Approved, ReturnStatus.Rejected, ReturnStatus.Received];

    private static readonly Dictionary<string, string[]> Allowed = new()
    {
        [ReturnStatus.Requested] = [ReturnStatus.Approved, ReturnStatus.Rejected],
        [ReturnStatus.Approved] = [ReturnStatus.Received],
    };

    public async Task<Page<AdminReturnDto>> ListAsync(string? status, string? cursor, int? limit, CancellationToken ct)
    {
        var take = Cursor.Limit(limit);
        if (status is not null && !new[] { "requested", "approved", "rejected", "received", "refunded", "cancelled" }.Contains(status))
        {
            throw new ApiException(ProblemCodes.ValidationFailed, "status is not valid.", [new ProblemError("status", "is not a known return status")]);
        }

        var query = db.ReturnRequests.AsNoTracking().AsQueryable();
        if (status is not null)
        {
            query = query.Where(r => r.Status == status);
        }

        var rows = await ReturnMapper.Include(ReturnMapper.After(query, cursor))
            .OrderByDescending(r => r.CreatedAt).ThenByDescending(r => r.Id).Take(take + 1).ToListAsync(ct);
        var page = rows.Take(take).ToList();
        return new Page<AdminReturnDto>(await ToAdminAsync(page, ct), rows.Count > take ? ReturnMapper.NextCursor(page[^1]) : null);
    }

    public async Task<AdminReturnDto> GetAsync(Guid id, CancellationToken ct)
    {
        var row = await ReturnMapper.Include(db.ReturnRequests.AsNoTracking()).FirstOrDefaultAsync(r => r.Id == id, ct)
            ?? throw new ApiException(ProblemCodes.NotFound, "That return does not exist.");
        return (await ToAdminAsync([row], ct))[0];
    }

    public async Task<AdminReturnDto> SetStatusAsync(Guid id, ReturnStatusRequest request, CancellationToken ct)
    {
        var note = request.ResolutionNote?.Trim();
        new Validator()
            .Require(request.Status is not null && Targets.Contains(request.Status), "status", "must be approved, rejected or received")
            .Require((note?.Length ?? 0) <= 280, "resolutionNote", "must be at most 280 characters")
            .ThrowIfInvalid();
        var to = request.Status!;

        var current = await db.ReturnRequests.AsNoTracking().Where(r => r.Id == id)
            .Select(r => new { r.Status, r.Number, OrderNumber = r.Order.Number, r.Order.Email }).FirstOrDefaultAsync(ct)
            ?? throw new ApiException(ProblemCodes.NotFound, "That return does not exist.");
        if (!Allowed.TryGetValue(current.Status, out var next) || !next.Contains(to))
        {
            throw new ApiException(ProblemCodes.InvalidStatusTransition, $"A return that is {current.Status} cannot become {to}.");
        }

        await using var tx = await db.Database.BeginTransactionAsync(ct);
        var resolution = string.IsNullOrEmpty(note) ? null : note;
        var rows = await db.Database.ExecuteSqlInterpolatedAsync(
            $"""
             UPDATE return_requests SET status = {to}, resolution_note = COALESCE({resolution}, resolution_note), updated_at = now()
             WHERE id = {id} AND status = {current.Status}
             """, ct);
        if (rows != 1)
        {
            throw new ApiException(ProblemCodes.InvalidStatusTransition, "The return changed while you were editing it. Reload and try again.");
        }

        if (to == ReturnStatus.Received)
        {
            // Only the request that wins the conditional update above restocks, so a retry cannot add the units twice.
            await db.Database.ExecuteSqlInterpolatedAsync(
                $"""
                 UPDATE product_variants v SET stock_on_hand = v.stock_on_hand + r.q
                 FROM (SELECT oi.variant_id, sum(ri.quantity)::int AS q
                       FROM return_items ri JOIN order_items oi ON oi.id = ri.order_item_id
                       WHERE ri.return_id = {id} GROUP BY oi.variant_id) r
                 WHERE v.id = r.variant_id
                 """, ct);
        }

        await outbox.ReturnUpdate(current.Email, current.Number, current.OrderNumber, to, resolution, ct);
        await audit.WriteAsync("return.status", "return", id.ToString(), $"Return {current.Number} moved from {AuditText.Status(current.Status)} to {AuditText.Status(to)}",
            new Dictionary<string, object?[]> { ["status"] = [current.Status, to], ["resolutionNote"] = [null, resolution] }, ct);
        await tx.CommitAsync(ct);

        var row = await ReturnMapper.Include(db.ReturnRequests.AsNoTracking()).FirstAsync(r => r.Id == id, ct);
        return (await ToAdminAsync([row], ct))[0];
    }

    private async Task<List<AdminReturnDto>> ToAdminAsync(List<ReturnRequest> rows, CancellationToken ct)
    {
        var dtos = await ReturnMapper.ToDtosAsync(db, rows, ct);
        return [.. dtos.Zip(rows, (d, r) => new AdminReturnDto(
            d.Id, d.Number, d.OrderNumber, d.Status, d.Reason, d.Note, d.ResolutionNote, d.Items, d.RefundCents, d.CreatedAt, d.UpdatedAt, r.Order.Email, r.OrderId))];
    }
}
