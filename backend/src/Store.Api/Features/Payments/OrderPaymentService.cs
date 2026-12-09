using Microsoft.EntityFrameworkCore;
using Store.Api.Data;
using Store.Api.Domain;
using Store.Api.Infrastructure.Email;

namespace Store.Api.Features.Payments;

public interface IOrderPaymentService
{
    /// <summary>pending_payment -> paid exactly once; commits stock and converts the cart. False when already moved on.</summary>
    Task<bool> MarkPaidAsync(Guid orderId, string? paymentIntentId, CancellationToken ct = default);

    /// <summary>pending_payment -> expired exactly once; releases the reservation. False when already moved on.</summary>
    Task<bool> ExpireAsync(Guid orderId, string note, CancellationToken ct = default);
}

public sealed class OrderPaymentService(StoreDbContext db, IEmailOutbox outbox) : IOrderPaymentService
{
    public Task<bool> MarkPaidAsync(Guid orderId, string? paymentIntentId, CancellationToken ct = default) =>
        InTransactionAsync(async () =>
        {
            var rows = await db.Database.ExecuteSqlInterpolatedAsync(
                $"""
                 UPDATE orders SET status = 'paid', paid_at = now(), updated_at = now(),
                        payment_intent_id = COALESCE(payment_intent_id, {paymentIntentId})
                 WHERE id = {orderId} AND status = 'pending_payment'
                 """, ct);
            if (rows != 1)
            {
                return false;
            }

            await db.Database.ExecuteSqlInterpolatedAsync(
                $"""
                 UPDATE product_variants v
                 SET stock_on_hand = v.stock_on_hand - oi.quantity, stock_reserved = v.stock_reserved - oi.quantity
                 FROM order_items oi WHERE oi.order_id = {orderId} AND v.id = oi.variant_id
                 """, ct);
            await db.Database.ExecuteSqlInterpolatedAsync(
                $"""
                 UPDATE carts SET status = 'converted', updated_at = now()
                 WHERE id = (SELECT cart_id FROM orders WHERE id = {orderId})
                 """, ct);
            await AddEventAsync(orderId, OrderStatus.Paid, null, ct);
            var placed = await db.Orders.AsNoTracking().Where(o => o.Id == orderId)
                .Select(o => new { o.Email, o.Number, o.AccessToken, o.TotalCents, Items = o.Items.Select(i => new EmailLine(i.ProductName, i.VariantName, i.Quantity, i.UnitPriceCents)).ToList() })
                .FirstAsync(ct);
            await outbox.OrderPlaced(placed.Email, placed.Number, placed.AccessToken, placed.TotalCents, placed.Items, ct);
            return true;
        }, ct);

    public Task<bool> ExpireAsync(Guid orderId, string note, CancellationToken ct = default) =>
        InTransactionAsync(async () =>
        {
            var rows = await db.Database.ExecuteSqlInterpolatedAsync(
                $"UPDATE orders SET status = 'expired', updated_at = now() WHERE id = {orderId} AND status = 'pending_payment'", ct);
            if (rows != 1)
            {
                return false;
            }

            await db.Database.ExecuteSqlInterpolatedAsync(
                $"""
                 UPDATE product_variants v SET stock_reserved = v.stock_reserved - oi.quantity
                 FROM order_items oi WHERE oi.order_id = {orderId} AND v.id = oi.variant_id
                 """, ct);
            await AddEventAsync(orderId, OrderStatus.Expired, note, ct);
            return true;
        }, ct);

    private async Task AddEventAsync(Guid orderId, string status, string? note, CancellationToken ct)
    {
        await db.Database.ExecuteSqlInterpolatedAsync(
            $"INSERT INTO order_events (id, order_id, status, note, actor, created_at) VALUES ({Guid.CreateVersion7()}, {orderId}, {status}, {note}, 'system', now())", ct);
    }

    /// <summary>Joins the caller's transaction when there is one, else owns one.</summary>
    private async Task<bool> InTransactionAsync(Func<Task<bool>> work, CancellationToken ct)
    {
        if (db.Database.CurrentTransaction is not null)
        {
            return await work();
        }

        await using var tx = await db.Database.BeginTransactionAsync(ct);
        var result = await work();
        await tx.CommitAsync(ct);
        return result;
    }
}
