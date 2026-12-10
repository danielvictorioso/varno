using Microsoft.EntityFrameworkCore;
using Store.Api.Data;
using Store.Api.Domain;
using Store.Api.Features.Care;
using Store.Api.Features.Orders;
using Store.Api.Features.Payments;
using Store.Api.Infrastructure;
using Store.Api.Infrastructure.Email;

namespace Store.Api.Features.Admin;

public interface IRefundService
{
    Task<RefundDto> CreateAsync(Guid orderId, RefundRequest request, CancellationToken ct);

    Task<IReadOnlyList<RefundDto>> ListAsync(Guid orderId, CancellationToken ct);
}

public sealed class RefundService(StoreDbContext db, IPaymentGateway gateway, IEmailOutbox outbox, IAuditLog audit, IHttpContextAccessor accessor) : IRefundService
{
    public async Task<RefundDto> CreateAsync(Guid orderId, RefundRequest request, CancellationToken ct)
    {
        var reason = request.Reason?.Trim();
        new Validator()
            .Require(request.AmountCents is >= 1, "amountCents", "must be at least 1")
            .Text(reason, "reason", 1, 280)
            .ThrowIfInvalid();
        var amount = request.AmountCents!.Value;

        var order = await db.Orders.AsNoTracking().FirstOrDefaultAsync(o => o.Id == orderId, ct)
            ?? throw new ApiException(ProblemCodes.NotFound, "That order does not exist.");
        if (order.PaidAt is null)
        {
            throw new ApiException(ProblemCodes.InvalidStatusTransition, $"An order that is {order.Status} was never paid, so it cannot be refunded.");
        }

        string? returnNumber = null;
        if (request.ReturnId is { } returnId)
        {
            returnNumber = await db.ReturnRequests.AsNoTracking().Where(r => r.Id == returnId && r.OrderId == orderId).Select(r => r.Number).FirstOrDefaultAsync(ct)
                ?? throw new ApiException(ProblemCodes.ValidationFailed, "That return does not belong to this order.", [new ProblemError("returnId", "is not a return of this order")]);
        }

        // Claim the amount first with one conditional update, so parallel refunds can never add up to more than was paid.
        var refund = new Refund
        {
            OrderId = orderId, ReturnId = request.ReturnId, AmountCents = amount, Reason = reason!, Provider = gateway.Provider,
            Status = "pending", CreatedBy = CurrentUser(),
        };
        await using (var tx = await db.Database.BeginTransactionAsync(ct))
        {
            var claimed = await db.Database.ExecuteSqlInterpolatedAsync(
                $"UPDATE orders SET refunded_cents = refunded_cents + {amount}, updated_at = now() WHERE id = {orderId} AND refunded_cents::bigint + {(long)amount} <= total_cents::bigint", ct);
            if (claimed != 1)
            {
                var left = await db.Orders.AsNoTracking().Where(o => o.Id == orderId).Select(o => o.TotalCents - o.RefundedCents).FirstAsync(ct);
                throw new ApiException(ProblemCodes.RefundExceeds, $"Only {left} cents are left to refund on this order.",
                    [new ProblemError("amountCents", $"must be at most {left}", left)]);
            }

            db.Refunds.Add(refund);
            await db.SaveChangesAsync(ct);
            await tx.CommitAsync(ct);
        }

        RefundResult result;
        try
        {
            result = await gateway.RefundAsync(order, amount, refund.Id, ct);
        }
        catch (Exception ex)
        {
            await using var tx = await db.Database.BeginTransactionAsync(CancellationToken.None);
            await db.Database.ExecuteSqlInterpolatedAsync(
                $"UPDATE orders SET refunded_cents = refunded_cents - {amount}, updated_at = now() WHERE id = {orderId}", CancellationToken.None);
            await db.Database.ExecuteSqlInterpolatedAsync($"UPDATE refunds SET status = 'failed' WHERE id = {refund.Id}", CancellationToken.None);
            await audit.WriteAsync("refund.failed", "order", orderId.ToString(), $"Refund of {EmailTemplates.Money(amount)} on order {order.Number} was refused by {gateway.Provider}",
                new Dictionary<string, object?[]> { ["amountCents"] = [null, amount] }, CancellationToken.None);
            await tx.CommitAsync(CancellationToken.None);
            if (ex is OperationCanceledException)
            {
                throw;
            }

            throw ex is ApiException { Code: ProblemCodes.RefundFailed } ? ex : new ApiException(ProblemCodes.RefundFailed, "The payment provider refused the refund.");
        }

        await using (var tx = await db.Database.BeginTransactionAsync(ct))
        {
            await db.Database.ExecuteSqlInterpolatedAsync(
                $"UPDATE refunds SET status = {result.Status}, provider_ref = {result.ProviderRef} WHERE id = {refund.Id}", CancellationToken.None);
            var before = order.RefundedCents;
            var full = await db.Database.ExecuteSqlInterpolatedAsync(
                $"""
                 UPDATE orders SET status = 'refunded', updated_at = now()
                 WHERE id = {orderId} AND refunded_cents = total_cents AND status <> 'refunded'
                 """, CancellationToken.None);
            if (full == 1)
            {
                await db.Database.ExecuteSqlInterpolatedAsync(
                    $"INSERT INTO order_events (id, order_id, status, note, actor, created_at) VALUES ({Guid.CreateVersion7()}, {orderId}, 'refunded', {reason}, 'admin', now())", CancellationToken.None);
            }

            if (request.ReturnId is { } rid)
            {
                await db.Database.ExecuteSqlInterpolatedAsync(
                    $"UPDATE return_requests SET status = 'refunded', updated_at = now() WHERE id = {rid} AND status IN ('requested','approved','received')", CancellationToken.None);
            }

            await outbox.RefundIssued(order.Email, order.Number, amount, CancellationToken.None);
            await audit.WriteAsync("refund.create", "order", orderId.ToString(), $"Refunded {EmailTemplates.Money(amount)} on order {order.Number}",
                new Dictionary<string, object?[]> { ["refundedCents"] = [before, before + amount], ["reason"] = [null, reason] }, CancellationToken.None);
            await tx.CommitAsync(ct);
        }

        return new RefundDto(refund.Id, amount, reason!, refund.Provider, result.Status, refund.CreatedAt, returnNumber);
    }

    public async Task<IReadOnlyList<RefundDto>> ListAsync(Guid orderId, CancellationToken ct) =>
        await db.Refunds.AsNoTracking().Where(r => r.OrderId == orderId).OrderBy(r => r.CreatedAt).ThenBy(r => r.Id)
            .Select(r => new RefundDto(r.Id, r.AmountCents, r.Reason, r.Provider, r.Status, r.CreatedAt, r.Return == null ? null : r.Return.Number))
            .ToListAsync(ct);

    private Guid CurrentUser() =>
        Guid.TryParse(accessor.HttpContext?.User.FindFirst(System.Security.Claims.ClaimTypes.NameIdentifier)?.Value, out var id)
            ? id
            : throw new ApiException(ProblemCodes.Unauthorized);
}
