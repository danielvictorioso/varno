using System.Globalization;
using Microsoft.EntityFrameworkCore;
using Store.Api.Data;
using Store.Api.Domain;
using Store.Api.Infrastructure;

namespace Store.Api.Features.Admin;

public interface IAdminAnalyticsService
{
    Task<AnalyticsDto> GetAsync(string? range, CancellationToken ct);
}

/// <summary>
/// Revenue counts orders that were paid (paid, fulfilled, shipped, delivered, refunded) net of what was refunded on them,
/// attributed to the day the order was paid. Windows are UTC calendar days (30d, 90d) or calendar months (12m) ending now.
/// </summary>
public sealed class AdminAnalyticsService(StoreDbContext db) : IAdminAnalyticsService
{
    private static readonly string[] Ranges = ["30d", "90d", "12m"];

    internal sealed class BucketRow
    {
        public string Bucket { get; set; } = string.Empty;
        public long Cents { get; set; }
        public int Orders { get; set; }
        public long Refunded { get; set; }
        public long Units { get; set; }
        public long Returned { get; set; }
    }

    internal sealed class TopRow
    {
        public Guid ProductId { get; set; }
        public string Name { get; set; } = string.Empty;
        public int Units { get; set; }
        public long Cents { get; set; }
    }

    internal sealed class CategoryRow
    {
        public string Slug { get; set; } = string.Empty;
        public string Name { get; set; } = string.Empty;
        public long Cents { get; set; }
    }

    public async Task<AnalyticsDto> GetAsync(string? range, CancellationToken ct)
    {
        range ??= "30d";
        if (!Ranges.Contains(range))
        {
            throw new ApiException(ProblemCodes.ValidationFailed, "range must be 30d, 90d or 12m.", [new ProblemError("range", "must be 30d, 90d or 12m")]);
        }

        var monthly = range == "12m";
        var today = DateOnly.FromDateTime(DateTime.UtcNow);
        DateOnly start, end, prevStart;
        if (monthly)
        {
            var thisMonth = new DateOnly(today.Year, today.Month, 1);
            start = thisMonth.AddMonths(-11);
            end = thisMonth.AddMonths(1);
            prevStart = start.AddMonths(-12);
        }
        else
        {
            var days = range == "30d" ? 30 : 90;
            start = today.AddDays(-(days - 1));
            end = today.AddDays(1);
            prevStart = start.AddDays(-days);
        }

        var startAt = Utc(start);
        var endAt = Utc(end);
        var prevStartAt = Utc(prevStart);
        var unit = monthly ? "month" : "day";
        var paid = AdminCustomerService.PaidFamily;

        // One pass over both periods: per-bucket money, units sold and units returned.
        var buckets = await db.Database.SqlQuery<BucketRow>(
            $"""
             SELECT to_char(date_trunc({unit}::text, x.paid_at AT TIME ZONE 'UTC'), 'YYYY-MM-DD') AS "Bucket",
                    sum(x.total_cents - x.refunded_cents)::bigint AS "Cents", count(*)::int AS "Orders",
                    sum(x.refunded_cents)::bigint AS "Refunded", sum(x.units)::bigint AS "Units", sum(x.returned)::bigint AS "Returned"
             FROM (
                 SELECT o.paid_at, o.total_cents, o.refunded_cents,
                        (SELECT coalesce(sum(i.quantity), 0) FROM order_items i WHERE i.order_id = o.id) AS units,
                        (SELECT coalesce(sum(ri.quantity), 0) FROM return_items ri JOIN return_requests rr ON rr.id = ri.return_id
                         WHERE rr.order_id = o.id AND rr.status NOT IN ('rejected', 'cancelled')) AS returned
                 FROM orders o
                 WHERE o.paid_at >= {prevStartAt} AND o.paid_at < {endAt} AND o.status = ANY({paid}::text[])
             ) x
             GROUP BY 1
             """).ToListAsync(ct);

        var top = await db.Database.SqlQuery<TopRow>(
            $"""
             SELECT i.product_id AS "product_id", max(i.product_name) AS "Name", sum(i.quantity)::int AS "Units", sum(i.line_total_cents)::bigint AS "Cents"
             FROM order_items i JOIN orders o ON o.id = i.order_id
             WHERE o.paid_at >= {startAt} AND o.paid_at < {endAt} AND o.status = ANY({paid}::text[])
             GROUP BY i.product_id ORDER BY 4 DESC, 3 DESC, 1 LIMIT 10
             """).ToListAsync(ct);

        var categories = await db.Database.SqlQuery<CategoryRow>(
            $"""
             SELECT c.slug AS "Slug", c.name AS "Name", sum(i.line_total_cents)::bigint AS "Cents"
             FROM order_items i JOIN orders o ON o.id = i.order_id JOIN products p ON p.id = i.product_id JOIN categories c ON c.id = p.category_id
             WHERE o.paid_at >= {startAt} AND o.paid_at < {endAt} AND o.status = ANY({paid}::text[])
             GROUP BY c.slug, c.name ORDER BY 3 DESC, c.slug
             """).ToListAsync(ct);

        var statusCounts = await db.Orders.AsNoTracking().Where(o => o.CreatedAt >= startAt && o.CreatedAt < endAt)
            .GroupBy(o => o.Status).Select(g => new { Status = g.Key, N = g.Count() }).ToListAsync(ct);
        var statusMix = AdminSummaryService.AllStatuses.ToDictionary(s => s, s => statusCounts.FirstOrDefault(c => c.Status == s)?.N ?? 0);

        var newCustomers = await AdminCustomerService.Customers(db).Where(u => u.CreatedAt >= prevStartAt && u.CreatedAt < endAt)
            .GroupBy(u => u.CreatedAt >= startAt).Select(g => new { Current = g.Key, N = g.Count() }).ToListAsync(ct);

        var startKey = Key(start);
        var current = buckets.Where(b => string.CompareOrdinal(b.Bucket, startKey) >= 0).ToList();
        var previous = buckets.Where(b => string.CompareOrdinal(b.Bucket, startKey) < 0).ToList();

        var byBucket = current.ToDictionary(b => b.Bucket);
        var series = new List<RevenuePoint>();
        for (var d = start; d < end; d = monthly ? d.AddMonths(1) : d.AddDays(1))
        {
            var key = Key(d);
            byBucket.TryGetValue(key, out var row);
            series.Add(new RevenuePoint(key, row?.Cents ?? 0, row?.Orders ?? 0));
        }

        // The prior period's buckets, in order and zero-filled, so the chart can overlay it point by point.
        var prevByBucket = previous.ToDictionary(b => b.Bucket);
        var previousSeries = new List<RevenuePoint>();
        for (var d = prevStart; d < start; d = monthly ? d.AddMonths(1) : d.AddDays(1))
        {
            var key = Key(d);
            prevByBucket.TryGetValue(key, out var row);
            previousSeries.Add(new RevenuePoint(key, row?.Cents ?? 0, row?.Orders ?? 0));
        }

        return new AnalyticsDto(
            range,
            Totals(current, newCustomers.FirstOrDefault(n => n.Current)?.N ?? 0),
            Totals(previous, newCustomers.FirstOrDefault(n => !n.Current)?.N ?? 0),
            series,
            previousSeries,
            [.. top.Select(t => new TopProductDto(t.ProductId, t.Name, t.Units, t.Cents))],
            [.. categories.Select(c => new CategoryMixDto(c.Slug, c.Name, c.Cents))],
            statusMix);
    }

    private static AnalyticsTotals Totals(List<BucketRow> rows, int newCustomers)
    {
        var revenue = rows.Sum(r => r.Cents);
        var orders = rows.Sum(r => r.Orders);
        var units = rows.Sum(r => r.Units);
        var returned = rows.Sum(r => r.Returned);
        return new AnalyticsTotals(
            revenue, orders, orders == 0 ? 0 : (revenue + orders / 2) / orders, rows.Sum(r => r.Refunded),
            units == 0 ? 0 : Math.Round((double)returned / units, 4), newCustomers);
    }

    private static DateTimeOffset Utc(DateOnly d) => new(d.ToDateTime(TimeOnly.MinValue), TimeSpan.Zero);

    private static string Key(DateOnly d) => d.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture);
}
