using System.Net;
using Microsoft.EntityFrameworkCore;

namespace Store.Tests;

[Collection("api")]
public sealed class AdminAccessTests(ApiFactory f)
{
    public static TheoryData<string, string> Routes()
    {
        var id = Guid.NewGuid();
        return new TheoryData<string, string>
        {
            { "GET", "/api/v1/admin/summary" },
            { "GET", "/api/v1/admin/products" },
            { "POST", "/api/v1/admin/products" },
            { "GET", $"/api/v1/admin/products/{id}" },
            { "PUT", $"/api/v1/admin/products/{id}" },
            { "PATCH", $"/api/v1/admin/variants/{id}/stock" },
            { "GET", "/api/v1/admin/orders" },
            { "GET", $"/api/v1/admin/orders/{id}" },
            { "POST", $"/api/v1/admin/orders/{id}/status" },
            { "GET", "/api/v1/admin/reviews" },
            { "PATCH", $"/api/v1/admin/reviews/{id}" },
        };
    }

    [Theory]
    [MemberData(nameof(Routes))]
    public async Task Anonymous_is_401_and_customer_is_403_on_every_admin_route(string method, string url)
    {
        object? body = method == "GET" ? null : new { };
        (await new Client(f).Send(new HttpMethod(method), url, body)).AssertProblem(HttpStatusCode.Unauthorized, "unauthorized");
        var (customer, _, _) = await Kit.SignedIn(f);
        (await customer.Send(new HttpMethod(method), url, body)).AssertProblem(HttpStatusCode.Forbidden, "forbidden");
        var admin = await f.Admin();
        var ok = await admin.Send(new HttpMethod(method), url, body);
        Assert.NotEqual(HttpStatusCode.Unauthorized, ok.Status);
        Assert.NotEqual(HttpStatusCode.Forbidden, ok.Status);
    }

    [Fact]
    public async Task Api_responses_carry_security_headers_and_admin_is_not_cached()
    {
        var reply = await new Client(f).Get("/api/v1/categories");
        Assert.Equal("nosniff", reply.Raw.Headers.GetValues("X-Content-Type-Options").Single());
        Assert.Equal("strict-origin-when-cross-origin", reply.Raw.Headers.GetValues("Referrer-Policy").Single());
        var problem = await new Client(f).Get("/api/v1/admin/summary");
        Assert.Equal("nosniff", problem.Raw.Headers.GetValues("X-Content-Type-Options").Single());
        var admin = await (await f.Admin()).Get("/api/v1/admin/summary");
        Assert.Contains("no-store", admin.Raw.Headers.CacheControl!.ToString());
    }
}

public sealed class AdminSummaryTests(ApiFactory f) : IClassFixture<ApiFactory>
{
    [Fact]
    public async Task Summary_is_zero_filled_then_counts_only_recent_paid_family_orders()
    {
        var admin = await f.Admin();
        var empty = await admin.Get("/api/v1/admin/summary");
        empty.AssertStatus(HttpStatusCode.OK);
        Assert.Equal(0, empty["revenue30dCents"].GetInt64());
        Assert.Equal(0, empty["orders30d"].GetInt32());
        Assert.Equal(new[] { "pending_payment", "paid", "fulfilled", "shipped", "delivered", "cancelled", "expired", "refunded" }.Order(),
            empty["ordersByStatus"].EnumerateObject().Select(p => p.Name).Order());
        Assert.All(empty["ordersByStatus"].EnumerateObject(), p => Assert.Equal(0, p.Value.GetInt32()));
        var days = empty["revenueByDay"].EnumerateArray().Select(d => d.GetProperty("date").GetString()!).ToList();
        Assert.Equal(30, days.Count);
        Assert.Equal(days.Order(), days);
        Assert.Equal(DateTime.UtcNow.ToString("yyyy-MM-dd"), days[^1]);
        Assert.All(empty["revenueByDay"].EnumerateArray(), d => Assert.Equal(0, d.GetProperty("cents").GetInt64()));
        var low = empty["lowStock"].EnumerateArray().Select(l => l.GetProperty("available").GetInt32()).ToList();
        Assert.NotEmpty(low);
        Assert.All(low, a => Assert.InRange(a, 0, 3));
        Assert.Equal(low.Order(), low);

        var v = await f.NewVariant(10, 20000);
        var (_, o1, _, _) = await f.Buyer(v);
        var (_, o2, _, _) = await f.Buyer(v);
        var (_, o3, _, _) = await f.Buyer(v);
        var (_, o4, _, _) = await f.Buyer(v);
        await f.SetOrderStatus(o2, "cancelled");
        await f.Db(db => db.Orders.Where(o => o.Id == o3).ExecuteUpdateAsync(s => s.SetProperty(o => o.PaidAt, DateTimeOffset.UtcNow.AddDays(-40))));
        await f.SetOrderStatus(o4, "delivered");

        var total = await f.Db(db => db.Orders.Where(o => o.Id == o1 || o.Id == o4).SumAsync(o => o.TotalCents));
        var summary = await admin.Get("/api/v1/admin/summary");
        Assert.Equal(total, summary["revenue30dCents"].GetInt64());
        Assert.Equal(2, summary["orders30d"].GetInt32());
        Assert.Equal(total, summary["revenueByDay"].EnumerateArray().Sum(d => d.GetProperty("cents").GetInt64()));
        Assert.Equal(1, summary["ordersByStatus"].GetProperty("cancelled").GetInt32());
        Assert.Equal(1, summary["ordersByStatus"].GetProperty("delivered").GetInt32());
        Assert.Equal(2, summary["ordersByStatus"].GetProperty("paid").GetInt32());
    }
}
