using Microsoft.EntityFrameworkCore;
using Store.Api.Data;

namespace Store.Api.Features.Payments;

/// <summary>Expires pending orders whose 15-minute reservation lapsed and releases their stock.</summary>
public sealed class ReservationSweeper(IServiceScopeFactory scopes, IConfiguration config, ILogger<ReservationSweeper> logger) : BackgroundService
{
    public async Task<int> SweepOnceAsync(CancellationToken ct = default)
    {
        await using var scope = scopes.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<StoreDbContext>();
        var payments = scope.ServiceProvider.GetRequiredService<IOrderPaymentService>();

        await using var tx = await db.Database.BeginTransactionAsync(ct);
        var ids = await db.Database.SqlQuery<Guid>(
            $"""
             SELECT id AS "Value" FROM orders
             WHERE status = 'pending_payment' AND reservation_expires_at < now()
             ORDER BY reservation_expires_at LIMIT 100 FOR UPDATE SKIP LOCKED
             """).ToListAsync(ct);
        var expired = 0;
        foreach (var id in ids)
        {
            if (await payments.ExpireAsync(id, "reservation expired", ct))
            {
                expired++;
            }
        }

        await tx.CommitAsync(ct);
        return expired;
    }

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        var seconds = Math.Clamp(config.GetValue("Sweepers:ReservationIntervalSeconds", 60), 1, 60 * 60 * 24 * 7);
        using var timer = new PeriodicTimer(TimeSpan.FromSeconds(seconds));
        while (await WaitAsync(timer, stoppingToken))
        {
            try
            {
                var count = await SweepOnceAsync(stoppingToken);
                if (count > 0)
                {
                    logger.LogInformation("Expired {Count} unpaid orders", count);
                }
            }
            catch (Exception ex) when (ex is not OperationCanceledException)
            {
                logger.LogError(ex, "Reservation sweep failed");
            }
        }
    }

    private static async Task<bool> WaitAsync(PeriodicTimer timer, CancellationToken ct)
    {
        try
        {
            return await timer.WaitForNextTickAsync(ct);
        }
        catch (OperationCanceledException)
        {
            return false;
        }
    }
}
