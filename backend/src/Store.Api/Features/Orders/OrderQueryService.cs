using System.Globalization;
using Microsoft.EntityFrameworkCore;
using Store.Api.Data;
using Store.Api.Domain;
using Store.Api.Features.Care;
using Store.Api.Infrastructure;

namespace Store.Api.Features.Orders;

public interface IOrderQueryService
{
    Task<Page<OrderSummaryDto>> ListAsync(Guid userId, string? cursor, int? limit, CancellationToken ct);

    /// <summary>Owner (userId) or holder of the access token; anything else is not_found.</summary>
    Task<OrderDto> GetByNumberAsync(string number, Guid? userId, string? token, CancellationToken ct);

    Task<OrderDto> GetByIdAsync(Guid id, CancellationToken ct);
}

public sealed class OrderQueryService(StoreDbContext db) : IOrderQueryService
{
    public const int ReturnWindowDays = 30;

    public async Task<Page<OrderSummaryDto>> ListAsync(Guid userId, string? cursor, int? limit, CancellationToken ct)
    {
        var take = Cursor.Limit(limit);
        var query = db.Orders.AsNoTracking().Where(o => o.UserId == userId);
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
            .Select(o => new { o.Id, o.Number, o.Status, o.TotalCents, o.CreatedAt, ItemCount = o.Items.Sum(i => i.Quantity) })
            .ToListAsync(ct);
        var items = rows.Take(take).Select(r => new OrderSummaryDto(r.Id, r.Number, r.Status, r.TotalCents, r.ItemCount, r.CreatedAt)).ToList();
        string? next = null;
        if (rows.Count > take)
        {
            var last = rows[take - 1];
            next = Cursor.Encode(last.CreatedAt.UtcTicks.ToString(CultureInfo.InvariantCulture), last.Id.ToString());
        }

        return new Page<OrderSummaryDto>(items, next);
    }

    public async Task<OrderDto> GetByNumberAsync(string number, Guid? userId, string? token, CancellationToken ct)
    {
        var order = await db.Orders.AsNoTracking().FirstOrDefaultAsync(o => o.Number == number, ct);
        var allowed = order is not null
            && ((userId is not null && order.UserId == userId)
                || (!string.IsNullOrEmpty(token) && Tokens.FixedEquals(order.AccessToken, token)));
        if (!allowed)
        {
            throw new ApiException(ProblemCodes.NotFound, "That order does not exist.");
        }

        return await GetByIdAsync(order!.Id, ct);
    }

    public async Task<OrderDto> GetByIdAsync(Guid id, CancellationToken ct)
    {
        var order = await db.Orders.AsNoTracking().AsSplitQuery()
            .Include(o => o.Items).Include(o => o.Events)
            .FirstOrDefaultAsync(o => o.Id == id, ct)
            ?? throw new ApiException(ProblemCodes.NotFound, "That order does not exist.");

        var productIds = order.Items.Select(i => i.ProductId).Distinct().ToList();
        var images = await db.ProductImages.AsNoTracking().Where(i => productIds.Contains(i.ProductId))
            .OrderBy(i => i.Position).ToListAsync(ct);
        var slugs = await db.Products.AsNoTracking().Where(p => productIds.Contains(p.Id)).ToDictionaryAsync(p => p.Id, p => p.Slug, ct);

        var shipment = await db.Shipments.AsNoTracking().Include(s => s.Events).FirstOrDefaultAsync(s => s.OrderId == id, ct);
        var returns = await db.ReturnRequests.AsNoTracking().Where(r => r.OrderId == id).OrderBy(r => r.CreatedAt)
            .Select(r => new { r.Number, r.Status }).ToListAsync(ct);
        var returned = await db.ReturnItems.AsNoTracking()
            .Where(ri => ri.Return.OrderId == id && ri.Return.Status != ReturnStatus.Rejected && ri.Return.Status != ReturnStatus.Cancelled)
            .GroupBy(ri => ri.OrderItemId).Select(g => new { g.Key, Quantity = g.Sum(x => x.Quantity) })
            .ToDictionaryAsync(x => x.Key, x => x.Quantity, ct);

        var items = order.Items.OrderBy(i => i.ProductName).ThenBy(i => i.VariantName).Select(i =>
        {
            var image = images.FirstOrDefault(x => x.ProductId == i.ProductId && x.VariantId == i.VariantId)
                        ?? images.FirstOrDefault(x => x.ProductId == i.ProductId);
            return new OrderItemDto(
                i.Id, slugs.GetValueOrDefault(i.ProductId, string.Empty), i.ProductName, i.VariantName, i.Sku,
                image is null ? null : new ImageDto(image.Url, image.Alt, image.VariantId),
                i.UnitPriceCents, i.Quantity, i.LineTotalCents, Math.Max(0, i.Quantity - returned.GetValueOrDefault(i.Id)));
        }).ToList();

        var deliveredAt = order.Status == OrderStatus.Delivered
            ? order.Events.Where(e => e.Status == OrderStatus.Delivered).Select(e => (DateTimeOffset?)e.CreatedAt).Max()
            : null;

        return new OrderDto(
            order.Id, order.Number, order.Status, order.TotalCents, order.Items.Sum(i => i.Quantity), order.CreatedAt,
            order.Email, items, JsonDocs.Parse(order.ShippingAddress), order.ShippingMethod,
            order.SubtotalCents, order.ShippingCents, order.TaxCents,
            [.. order.Events.OrderBy(e => e.CreatedAt).Select(e => new OrderEventDto(e.Status, e.Note, e.CreatedAt))],
            order.Status == OrderStatus.PendingPayment ? order.ReservationExpiresAt : null, order.PaidAt,
            order.RefundedCents, shipment is null ? null : Carriers.ToDto(shipment),
            [.. returns.Select(r => new OrderReturnRefDto(r.Number, r.Status))], deliveredAt?.AddDays(ReturnWindowDays));
    }
}
