using Microsoft.EntityFrameworkCore;
using Store.Api.Data;
using Store.Api.Domain;
using Store.Api.Features.Care;
using Store.Api.Features.Orders;
using Store.Api.Infrastructure;
using Store.Api.Infrastructure.Email;

namespace Store.Api.Features.Admin;

public interface IShipmentService
{
    Task<OrderDto> CreateAsync(Guid orderId, ShipmentRequest request, CancellationToken ct);

    Task<OrderDto> AddEventAsync(Guid orderId, ShipmentEventRequest request, CancellationToken ct);
}

public sealed class ShipmentService(StoreDbContext db, IOrderQueryService orders, IEmailOutbox outbox, IAuditLog audit) : IShipmentService
{
    private static readonly string[] Statuses = ["label_created", "in_transit", "out_for_delivery", "delivered", "exception"];

    public async Task<OrderDto> CreateAsync(Guid orderId, ShipmentRequest request, CancellationToken ct)
    {
        var carrier = request.Carrier?.Trim().ToLowerInvariant();
        var tracking = request.TrackingNumber?.Trim();
        new Validator()
            .Require(carrier is not null && Carriers.All.Contains(carrier), "carrier", "must be ups, fedex, usps or dhl")
            .Text(tracking, "trackingNumber", 1, 60)
            .ThrowIfInvalid();

        var order = await db.Orders.AsNoTracking().Where(o => o.Id == orderId).Select(o => new { o.Status, o.Number, o.Email }).FirstOrDefaultAsync(ct)
            ?? throw new ApiException(ProblemCodes.NotFound, "That order does not exist.");
        if (order.Status != OrderStatus.Fulfilled)
        {
            throw new ApiException(ProblemCodes.InvalidStatusTransition, $"Only a fulfilled order can be shipped; this one is {order.Status}.");
        }

        await using var tx = await db.Database.BeginTransactionAsync(ct);
        var rows = await db.Database.ExecuteSqlInterpolatedAsync(
            $"UPDATE orders SET status = 'shipped', updated_at = now() WHERE id = {orderId} AND status = 'fulfilled'", ct);
        if (rows != 1)
        {
            throw new ApiException(ProblemCodes.InvalidStatusTransition, "The order changed while you were editing it. Reload and try again.");
        }

        var now = DateTimeOffset.UtcNow;
        var shipment = new Shipment { OrderId = orderId, Carrier = carrier!, TrackingNumber = tracking!, EstimatedDelivery = request.EstimatedDelivery, CreatedAt = now };
        shipment.Events.Add(new ShipmentEvent { Status = "label_created", OccurredAt = now });
        db.Shipments.Add(shipment);
        await db.SaveChangesAsync(ct);
        await db.Database.ExecuteSqlInterpolatedAsync(
            $"INSERT INTO order_events (id, order_id, status, note, actor, created_at) VALUES ({Guid.CreateVersion7()}, {orderId}, 'shipped', {$"{carrier!.ToUpperInvariant()} {tracking}"}, 'admin', now())", ct);
        await outbox.OrderShipped(order.Email, order.Number, carrier!, tracking!, Carriers.TrackingUrl(carrier!, tracking!),
            request.EstimatedDelivery?.ToString("yyyy-MM-dd", System.Globalization.CultureInfo.InvariantCulture), ct);
        await audit.WriteAsync("shipment.create", "order", orderId.ToString(), $"Shipped order {order.Number} with {carrier.ToUpperInvariant()} {tracking}",
            new Dictionary<string, object?[]> { ["status"] = ["fulfilled", "shipped"], ["trackingNumber"] = [null, tracking] }, ct);
        await tx.CommitAsync(ct);
        return await orders.GetByIdAsync(orderId, ct);
    }

    public async Task<OrderDto> AddEventAsync(Guid orderId, ShipmentEventRequest request, CancellationToken ct)
    {
        var location = request.Location?.Trim();
        var note = request.Note?.Trim();
        new Validator()
            .Require(request.Status is not null && Statuses.Contains(request.Status), "status", "must be one of " + string.Join(", ", Statuses))
            .Require((location?.Length ?? 0) <= 80, "location", "must be at most 80 characters")
            .Require((note?.Length ?? 0) <= 280, "note", "must be at most 280 characters")
            .ThrowIfInvalid();

        var order = await db.Orders.AsNoTracking().Where(o => o.Id == orderId).Select(o => new { o.Number, o.Email }).FirstOrDefaultAsync(ct)
            ?? throw new ApiException(ProblemCodes.NotFound, "That order does not exist.");
        var shipmentId = await db.Shipments.AsNoTracking().Where(s => s.OrderId == orderId).Select(s => (Guid?)s.Id).FirstOrDefaultAsync(ct)
            ?? throw new ApiException(ProblemCodes.NotFound, "That order has no shipment yet.");

        if (await db.ShipmentEvents.AsNoTracking().AnyAsync(e => e.ShipmentId == shipmentId && e.Status == "delivered", ct))
        {
            throw new ApiException(ProblemCodes.InvalidStatusTransition, $"Order {order.Number} is already delivered, so it cannot take more shipment events.");
        }

        await using var tx = await db.Database.BeginTransactionAsync(ct);
        var at = request.OccurredAt ?? DateTimeOffset.UtcNow;
        db.ShipmentEvents.Add(new ShipmentEvent
        {
            ShipmentId = shipmentId, Status = request.Status!, Location = string.IsNullOrEmpty(location) ? null : location,
            Note = string.IsNullOrEmpty(note) ? null : note, OccurredAt = at,
        });
        await db.SaveChangesAsync(ct);

        var summary = $"Shipment update on order {order.Number}: {AuditText.Status(request.Status!)}";
        var changes = new Dictionary<string, object?[]> { ["shipmentEvent"] = [null, request.Status] };
        if (request.Status == "delivered")
        {
            var rows = await db.Database.ExecuteSqlInterpolatedAsync(
                $"UPDATE orders SET status = 'delivered', updated_at = now() WHERE id = {orderId} AND status = 'shipped'", ct);
            if (rows == 1)
            {
                await db.Database.ExecuteSqlInterpolatedAsync(
                    $"INSERT INTO order_events (id, order_id, status, note, actor, created_at) VALUES ({Guid.CreateVersion7()}, {orderId}, 'delivered', null, 'admin', {at})", ct);
                await outbox.OrderDelivered(order.Email, order.Number, ct);
                changes["status"] = ["shipped", "delivered"];
            }
        }

        await audit.WriteAsync("shipment.event", "order", orderId.ToString(), summary, changes, ct);
        await tx.CommitAsync(ct);
        return await orders.GetByIdAsync(orderId, ct);
    }
}
