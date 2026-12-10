using System.Globalization;
using Microsoft.EntityFrameworkCore;
using Store.Api.Data;
using Store.Api.Domain;
using Store.Api.Features.Orders;
using Store.Api.Infrastructure;

namespace Store.Api.Features.Admin;

public interface IAdminOrderService
{
    Task<Page<AdminOrderSummaryDto>> ListAsync(string? status, string? q, string? cursor, int? limit, CancellationToken ct);

    Task<OrderDto> TransitionAsync(Guid id, OrderStatusRequest request, CancellationToken ct);
}

public sealed class AdminOrderService(StoreDbContext db, IOrderQueryService orders, IAuditLog audit) : IAdminOrderService
{
    private static readonly Dictionary<string, string[]> Allowed = new()
    {
        [OrderStatus.Paid] = [OrderStatus.Fulfilled, OrderStatus.Cancelled],
        [OrderStatus.Fulfilled] = [OrderStatus.Shipped, OrderStatus.Cancelled],
        [OrderStatus.Shipped] = [OrderStatus.Delivered],
    };

    public async Task<Page<AdminOrderSummaryDto>> ListAsync(string? status, string? q, string? cursor, int? limit, CancellationToken ct)
    {
        var take = Cursor.Limit(limit);
        if (status is not null && !AdminSummaryService.AllStatuses.Contains(status))
        {
            throw new ApiException(ProblemCodes.ValidationFailed, "status is not valid.", [new ProblemError("status", "is not a known order status")]);
        }

        var query = db.Orders.AsNoTracking().AsQueryable();
        if (status is not null)
        {
            query = query.Where(o => o.Status == status);
        }

        if (!string.IsNullOrWhiteSpace(q))
        {
            var term = q.Trim();
            var number = term.ToUpperInvariant();
            var prefix = term.Replace("\\", "\\\\").Replace("%", "\\%").Replace("_", "\\_") + "%";
            query = query.Where(o => o.Number == number || EF.Functions.ILike(o.Email, prefix, "\\"));
        }

        if (!string.IsNullOrEmpty(cursor))
        {
            var parts = Cursor.Decode(cursor, 2);
            if (!long.TryParse(parts[0], NumberStyles.Integer, CultureInfo.InvariantCulture, out var ticks) || !Guid.TryParse(parts[1], out var id))
            {
                throw new ApiException(ProblemCodes.ValidationFailed, "The cursor is not valid.", [new ProblemError("cursor", "is not valid")]);
            }

            var created = new DateTimeOffset(ticks, TimeSpan.Zero);
            query = query.Where(o => o.CreatedAt < created || (o.CreatedAt == created && o.Id.CompareTo(id) < 0));
        }

        var rows = await query.OrderByDescending(o => o.CreatedAt).ThenByDescending(o => o.Id).Take(take + 1)
            .Select(o => new { o.Id, o.Number, o.Status, o.TotalCents, o.CreatedAt, o.Email, ItemCount = o.Items.Sum(i => i.Quantity) })
            .ToListAsync(ct);
        var items = rows.Take(take).Select(r => new AdminOrderSummaryDto(r.Id, r.Number, r.Status, r.TotalCents, r.ItemCount, r.CreatedAt, r.Email)).ToList();
        string? next = null;
        if (rows.Count > take)
        {
            var last = rows[take - 1];
            next = Cursor.Encode(last.CreatedAt.UtcTicks.ToString(CultureInfo.InvariantCulture), last.Id.ToString());
        }

        return new Page<AdminOrderSummaryDto>(items, next);
    }

    public async Task<OrderDto> TransitionAsync(Guid id, OrderStatusRequest request, CancellationToken ct)
    {
        var note = request.Note?.Trim();
        new Validator()
            .Require(request.Status is not null && AdminSummaryService.AllStatuses.Contains(request.Status), "status", "is not a known order status")
            .Require((note?.Length ?? 0) <= 280, "note", "must be at most 280 characters")
            .ThrowIfInvalid();
        var to = request.Status!;

        var from = await db.Orders.AsNoTracking().Where(o => o.Id == id).Select(o => o.Status).FirstOrDefaultAsync(ct)
            ?? throw new ApiException(ProblemCodes.NotFound, "That order does not exist.");
        Refuse(from, to);

        await using var tx = await db.Database.BeginTransactionAsync(ct);
        var rows = await db.Database.ExecuteSqlInterpolatedAsync(
            $"UPDATE orders SET status = {to}, updated_at = now() WHERE id = {id} AND status = {from}", ct);
        if (rows != 1)
        {
            // Another request moved the order between our read and the conditional update.
            throw new ApiException(ProblemCodes.InvalidStatusTransition, "The order changed while you were editing it. Reload and try again.");
        }

        if (to == OrderStatus.Cancelled)
        {
            // On-hand stock was decremented when the order was paid, so a cancel puts it back.
            await db.Database.ExecuteSqlInterpolatedAsync(
                $"""
                 UPDATE product_variants v SET stock_on_hand = v.stock_on_hand + oi.q
                 FROM (SELECT variant_id, sum(quantity)::int AS q FROM order_items WHERE order_id = {id} GROUP BY variant_id) oi
                 WHERE v.id = oi.variant_id
                 """, ct);
        }

        await db.Database.ExecuteSqlInterpolatedAsync(
            $"INSERT INTO order_events (id, order_id, status, note, actor, created_at) VALUES ({Guid.CreateVersion7()}, {id}, {to}, {(string.IsNullOrEmpty(note) ? null : note)}, 'admin', now())", ct);
        var number = await db.Orders.AsNoTracking().Where(o => o.Id == id).Select(o => o.Number).FirstAsync(ct);
        await audit.WriteAsync("order.status", "order", id.ToString(), $"Order {number} moved from {AuditText.Status(from)} to {AuditText.Status(to)}",
            new Dictionary<string, object?[]> { ["status"] = [from, to], ["note"] = [null, string.IsNullOrEmpty(note) ? null : note] }, ct);
        await tx.CommitAsync(ct);
        return await orders.GetByIdAsync(id, ct);
    }

    private static void Refuse(string from, string to)
    {
        if (!Allowed.TryGetValue(from, out var next) || !next.Contains(to))
        {
            throw new ApiException(ProblemCodes.InvalidStatusTransition, $"An order that is {from} cannot become {to}.");
        }
    }
}
