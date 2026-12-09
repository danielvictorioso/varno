using System.Globalization;
using Microsoft.EntityFrameworkCore;
using Store.Api.Data;
using Store.Api.Domain;
using Store.Api.Features.Care;
using Store.Api.Features.Orders;
using Store.Api.Infrastructure;
using Store.Api.Infrastructure.Email;

namespace Store.Api.Features.Returns;

public interface IReturnService
{
    Task<ReturnDto> CreateAsync(Guid userId, string orderNumber, CreateReturnRequest request, CancellationToken ct);

    Task<Page<ReturnDto>> ListAsync(Guid userId, string? cursor, int? limit, CancellationToken ct);

    Task<ReturnDto> GetAsync(Guid userId, string number, CancellationToken ct);

    Task<ReturnDto> CancelAsync(Guid userId, string number, CancellationToken ct);
}

public sealed class ReturnService(StoreDbContext db, IEmailOutbox outbox) : IReturnService
{
    public static readonly string[] Reasons = ["changed_mind", "wrong_size", "not_as_described", "damaged", "other"];

    public async Task<ReturnDto> CreateAsync(Guid userId, string orderNumber, CreateReturnRequest request, CancellationToken ct)
    {
        var note = request.Note?.Trim();
        var lines = request.Items ?? [];
        new Validator()
            .Require(request.Reason is not null && Reasons.Contains(request.Reason), "reason", "must be one of " + string.Join(", ", Reasons))
            .Require((note?.Length ?? 0) <= 1000, "note", "must be at most 1000 characters")
            .Require(lines.Count >= 1, "items", "must list at least one item")
            .Require(lines.All(i => i.OrderItemId is not null && i.Quantity is >= 1), "items", "each item needs an orderItemId and a quantity of at least 1")
            .Require(lines.Select(i => i.OrderItemId).Distinct().Count() == lines.Count, "items", "must not repeat an item")
            .ThrowIfInvalid();

        var order = await db.Orders.AsNoTracking().FirstOrDefaultAsync(o => o.Number == orderNumber && o.UserId == userId, ct)
            ?? throw new ApiException(ProblemCodes.NotFound, "That order does not exist.");

        await using var tx = await db.Database.BeginTransactionAsync(ct);
        // Serialise returns per order so two requests cannot both claim the last unit.
        await db.Database.ExecuteSqlInterpolatedAsync($"SELECT id FROM orders WHERE id = {order.Id} FOR UPDATE", ct);

        var status = await db.Orders.AsNoTracking().Where(o => o.Id == order.Id).Select(o => o.Status).FirstAsync(ct);
        var deliveredAt = await db.OrderEvents.AsNoTracking().Where(e => e.OrderId == order.Id && e.Status == OrderStatus.Delivered)
            .Select(e => (DateTimeOffset?)e.CreatedAt).MaxAsync(ct);
        if (status != OrderStatus.Delivered || deliveredAt is null)
        {
            throw new ApiException(ProblemCodes.ReturnNotAllowed, "Only delivered orders can be returned.");
        }

        if (DateTimeOffset.UtcNow > deliveredAt.Value.AddDays(OrderQueryService.ReturnWindowDays))
        {
            throw new ApiException(ProblemCodes.ReturnNotAllowed, $"The {OrderQueryService.ReturnWindowDays}-day return window for this order has passed.");
        }

        var items = await db.OrderItems.AsNoTracking().Where(i => i.OrderId == order.Id).ToDictionaryAsync(i => i.Id, ct);
        var taken = await db.ReturnItems.AsNoTracking()
            .Where(ri => ri.Return.OrderId == order.Id && ri.Return.Status != ReturnStatus.Rejected && ri.Return.Status != ReturnStatus.Cancelled)
            .GroupBy(ri => ri.OrderItemId).Select(g => new { g.Key, Quantity = g.Sum(x => x.Quantity) })
            .ToDictionaryAsync(x => x.Key, x => x.Quantity, ct);
        foreach (var line in lines)
        {
            if (!items.TryGetValue(line.OrderItemId!.Value, out var item))
            {
                throw new ApiException(ProblemCodes.ValidationFailed, "An item is not part of this order.",
                    [new ProblemError("items", "contains an item that is not in this order")]);
            }

            if (line.Quantity!.Value > item.Quantity - taken.GetValueOrDefault(item.Id))
            {
                throw new ApiException(ProblemCodes.ReturnNotAllowed, $"Only {Math.Max(0, item.Quantity - taken.GetValueOrDefault(item.Id))} of {item.ProductName} can still be returned.");
            }
        }

        var seq = (await db.Database.SqlQuery<long>($"SELECT nextval('return_number_seq') AS \"Value\"").ToListAsync(ct)).Single();
        var now = DateTimeOffset.UtcNow;
        var entity = new ReturnRequest
        {
            Number = "RT-" + seq.ToString(CultureInfo.InvariantCulture),
            OrderId = order.Id,
            UserId = userId,
            Status = ReturnStatus.Requested,
            Reason = request.Reason!,
            Note = string.IsNullOrEmpty(note) ? null : note,
            CreatedAt = now,
            UpdatedAt = now,
        };
        foreach (var line in lines)
        {
            entity.Items.Add(new ReturnItem { OrderItemId = line.OrderItemId!.Value, Quantity = line.Quantity!.Value });
        }

        db.ReturnRequests.Add(entity);
        await db.SaveChangesAsync(ct);
        await outbox.ReturnRequested(order.Email, entity.Number, order.Number, ct);
        await tx.CommitAsync(ct);
        return await GetAsync(userId, entity.Number, ct);
    }

    public async Task<Page<ReturnDto>> ListAsync(Guid userId, string? cursor, int? limit, CancellationToken ct)
    {
        var take = Cursor.Limit(limit);
        var query = ReturnMapper.After(db.ReturnRequests.AsNoTracking().Where(r => r.UserId == userId), cursor);
        var rows = await ReturnMapper.Include(query).OrderByDescending(r => r.CreatedAt).ThenByDescending(r => r.Id).Take(take + 1).ToListAsync(ct);
        var page = rows.Take(take).ToList();
        var dtos = await ReturnMapper.ToDtosAsync(db, page, ct);
        return new Page<ReturnDto>(dtos, rows.Count > take ? ReturnMapper.NextCursor(page[^1]) : null);
    }

    public async Task<ReturnDto> GetAsync(Guid userId, string number, CancellationToken ct)
    {
        var row = await ReturnMapper.Include(db.ReturnRequests.AsNoTracking()).FirstOrDefaultAsync(r => r.Number == number && r.UserId == userId, ct)
            ?? throw new ApiException(ProblemCodes.NotFound, "That return does not exist.");
        return (await ReturnMapper.ToDtosAsync(db, [row], ct))[0];
    }

    public async Task<ReturnDto> CancelAsync(Guid userId, string number, CancellationToken ct)
    {
        var id = await db.ReturnRequests.AsNoTracking().Where(r => r.Number == number && r.UserId == userId).Select(r => (Guid?)r.Id).FirstOrDefaultAsync(ct)
            ?? throw new ApiException(ProblemCodes.NotFound, "That return does not exist.");
        var rows = await db.Database.ExecuteSqlInterpolatedAsync(
            $"UPDATE return_requests SET status = 'cancelled', updated_at = now() WHERE id = {id} AND status = 'requested'", ct);
        if (rows != 1)
        {
            throw new ApiException(ProblemCodes.InvalidStatusTransition, "Only a requested return can be cancelled.");
        }

        return await GetAsync(userId, number, ct);
    }
}

/// <summary>Shared loading and mapping for the customer and admin return views.</summary>
public static class ReturnMapper
{
    public static IQueryable<ReturnRequest> Include(IQueryable<ReturnRequest> query) =>
        query.AsSplitQuery().Include(r => r.Order).Include(r => r.Items).ThenInclude(i => i.OrderItem);

    public static IQueryable<ReturnRequest> After(IQueryable<ReturnRequest> query, string? cursor)
    {
        if (string.IsNullOrEmpty(cursor))
        {
            return query;
        }

        var parts = Cursor.Decode(cursor, 2);
        if (!long.TryParse(parts[0], NumberStyles.Integer, CultureInfo.InvariantCulture, out var ticks) || !Guid.TryParse(parts[1], out var id))
        {
            throw new ApiException(ProblemCodes.ValidationFailed, "The cursor is not valid.", [new ProblemError("cursor", "is not valid")]);
        }

        var created = new DateTimeOffset(ticks, TimeSpan.Zero);
        return query.Where(r => r.CreatedAt < created || (r.CreatedAt == created && r.Id.CompareTo(id) < 0));
    }

    public static string NextCursor(ReturnRequest last) =>
        Cursor.Encode(last.CreatedAt.UtcTicks.ToString(CultureInfo.InvariantCulture), last.Id.ToString());

    /// <summary>Rows must come from <see cref="Include"/>; images and refund totals are two more queries for the whole page.</summary>
    public static async Task<List<ReturnDto>> ToDtosAsync(StoreDbContext db, List<ReturnRequest> rows, CancellationToken ct)
    {
        if (rows.Count == 0)
        {
            return [];
        }

        var productIds = rows.SelectMany(r => r.Items).Select(i => i.OrderItem.ProductId).Distinct().ToList();
        var images = await db.ProductImages.AsNoTracking().Where(i => productIds.Contains(i.ProductId)).OrderBy(i => i.Position).ToListAsync(ct);
        var ids = rows.Select(r => r.Id).ToList();
        var refunded = await db.Refunds.AsNoTracking().Where(f => f.ReturnId != null && ids.Contains(f.ReturnId!.Value) && f.Status != "failed")
            .GroupBy(f => f.ReturnId!.Value).Select(g => new { g.Key, Cents = g.Sum(x => x.AmountCents) })
            .ToDictionaryAsync(x => x.Key, x => x.Cents, ct);

        return [.. rows.Select(r => new ReturnDto(
            r.Id, r.Number, r.Order.Number, r.Status, r.Reason, r.Note, r.ResolutionNote,
            [.. r.Items.OrderBy(i => i.OrderItem.ProductName).ThenBy(i => i.OrderItem.VariantName).Select(i =>
            {
                var oi = i.OrderItem;
                var image = images.FirstOrDefault(x => x.ProductId == oi.ProductId && x.VariantId == oi.VariantId)
                            ?? images.FirstOrDefault(x => x.ProductId == oi.ProductId);
                return new ReturnItemDto(oi.Id, oi.ProductName, oi.VariantName,
                    image is null ? null : new ImageDto(image.Url, image.Alt, image.VariantId), i.Quantity, oi.UnitPriceCents);
            })],
            refunded.GetValueOrDefault(r.Id), r.CreatedAt, r.UpdatedAt))];
    }
}
