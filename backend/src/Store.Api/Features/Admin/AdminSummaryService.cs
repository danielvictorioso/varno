using System.Globalization;
using Microsoft.EntityFrameworkCore;
using Store.Api.Data;
using Store.Api.Domain;

namespace Store.Api.Features.Admin;

public interface IAdminSummaryService
{
    Task<AdminSummaryDto> GetAsync(CancellationToken ct);
}

public sealed class AdminSummaryService(StoreDbContext db) : IAdminSummaryService
{
    public const int LowStockThreshold = 3;
    public const int Days = 30;
    internal static readonly string[] AllStatuses =
        [OrderStatus.PendingPayment, OrderStatus.Paid, OrderStatus.Fulfilled, OrderStatus.Shipped, OrderStatus.Delivered, OrderStatus.Cancelled, OrderStatus.Expired, OrderStatus.Refunded];

    internal sealed class DayRow
    {
        public string Day { get; set; } = string.Empty;
        public long Cents { get; set; }
        public int Orders { get; set; }
    }

    /// <summary>The window is the 30 UTC calendar days ending today, so revenueByDay sums to revenue30dCents.</summary>
    public async Task<AdminSummaryDto> GetAsync(CancellationToken ct)
    {
        var today = DateOnly.FromDateTime(DateTime.UtcNow);
        var first = today.AddDays(-(Days - 1));
        var start = new DateTimeOffset(first.ToDateTime(TimeOnly.MinValue), TimeSpan.Zero);

        var perDay = await db.Database.SqlQuery<DayRow>(
            $"""
             SELECT to_char(paid_at AT TIME ZONE 'UTC', 'YYYY-MM-DD') AS "Day", sum(total_cents)::bigint AS "Cents", count(*)::int AS "Orders"
             FROM orders
             WHERE paid_at >= {start} AND status IN ('paid', 'fulfilled', 'shipped', 'delivered')
             GROUP BY 1
             """).ToListAsync(ct);
        var byDay = perDay.ToDictionary(d => d.Day, d => d.Cents);
        var days = Enumerable.Range(0, Days)
            .Select(i => first.AddDays(i).ToString("yyyy-MM-dd", CultureInfo.InvariantCulture))
            .Select(d => new RevenueDayDto(d, byDay.GetValueOrDefault(d)))
            .ToList();

        var counts = await db.Orders.AsNoTracking().GroupBy(o => o.Status).Select(g => new { Status = g.Key, N = g.Count() }).ToListAsync(ct);
        var byStatus = AllStatuses.ToDictionary(s => s, s => counts.FirstOrDefault(c => c.Status == s)?.N ?? 0);

        var low = await db.ProductVariants.AsNoTracking()
            .Where(v => v.IsActive && v.Product.Status == ProductStatus.Active && v.StockOnHand - v.StockReserved <= LowStockThreshold)
            .OrderBy(v => v.StockOnHand - v.StockReserved).ThenBy(v => v.Sku)
            .Select(v => new LowStockDto(v.Id, v.Sku, v.Product.Name, v.Name, Math.Max(0, v.StockOnHand - v.StockReserved)))
            .ToListAsync(ct);

        return new AdminSummaryDto(perDay.Sum(d => d.Cents), perDay.Sum(d => d.Orders), byStatus, low, days);
    }
}
