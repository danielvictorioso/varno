using System.Net;
using System.Text;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging.Abstractions;
using Store.Api.Data.Seed;
using Store.Api.Domain;
using Store.Api.Features.Payments;
using Store.Api.Infrastructure;

namespace Store.Tests;

public sealed class StripeRefundTests
{
    private sealed class Stub(Func<HttpRequestMessage, string, HttpResponseMessage> respond) : HttpMessageHandler
    {
        public List<(string Url, string Body, string? Key)> Calls { get; } = [];

        protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken ct)
        {
            var body = request.Content is null ? string.Empty : await request.Content.ReadAsStringAsync(ct);
            Calls.Add((request.RequestUri!.ToString(), body, request.Headers.TryGetValues("Idempotency-Key", out var k) ? k.First() : null));
            return respond(request, body);
        }
    }

    private static StripePaymentGateway Gateway(Stub stub, string? secret = "sk_test_unit") =>
        new(new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string, string?> { ["Stripe:SecretKey"] = secret }).Build(),
            NullLogger<StripePaymentGateway>.Instance, new HttpClient(stub));

    private static HttpResponseMessage Json(HttpStatusCode status, string json) =>
        new(status) { Content = new StringContent(json, Encoding.UTF8, "application/json") };

    [Fact]
    public async Task Refunds_the_orders_payment_intent_for_the_amount()
    {
        var stub = new Stub((_, _) => Json(HttpStatusCode.OK, """{"id":"re_123","object":"refund","amount":1500,"status":"succeeded"}"""));
        var refundId = Guid.NewGuid();
        var result = await Gateway(stub).RefundAsync(new Order { PaymentIntentId = "pi_abc" }, 1500, refundId, CancellationToken.None);
        Assert.Equal("re_123", result.ProviderRef);
        Assert.Equal("succeeded", result.Status);
        var call = Assert.Single(stub.Calls);
        Assert.EndsWith("/v1/refunds", call.Url);
        Assert.Contains("payment_intent=pi_abc", call.Body);
        Assert.Contains("amount=1500", call.Body);
        Assert.Equal("refund-" + refundId, call.Key);
    }

    [Fact]
    public async Task A_pending_refund_is_reported_pending()
    {
        var stub = new Stub((_, _) => Json(HttpStatusCode.OK, """{"id":"re_9","object":"refund","amount":100,"status":"pending"}"""));
        Assert.Equal("pending", (await Gateway(stub).RefundAsync(new Order { PaymentIntentId = "pi_abc" }, 100, Guid.NewGuid(), CancellationToken.None)).Status);
    }

    [Fact]
    public async Task Stripe_errors_a_failed_status_and_missing_setup_become_refund_failed()
    {
        var refused = new Stub((_, _) => Json(HttpStatusCode.BadRequest, """{"error":{"type":"invalid_request_error","message":"Charge already refunded"}}"""));
        var ex = await Assert.ThrowsAsync<ApiException>(() => Gateway(refused).RefundAsync(new Order { PaymentIntentId = "pi_abc" }, 100, Guid.NewGuid(), CancellationToken.None));
        Assert.Equal(ProblemCodes.RefundFailed, ex.Code);

        var failed = new Stub((_, _) => Json(HttpStatusCode.OK, """{"id":"re_1","object":"refund","amount":100,"status":"failed"}"""));
        ex = await Assert.ThrowsAsync<ApiException>(() => Gateway(failed).RefundAsync(new Order { PaymentIntentId = "pi_abc" }, 100, Guid.NewGuid(), CancellationToken.None));
        Assert.Equal(ProblemCodes.RefundFailed, ex.Code);

        var idle = new Stub((_, _) => Json(HttpStatusCode.OK, "{}"));
        await Assert.ThrowsAsync<ApiException>(() => Gateway(idle, secret: null).RefundAsync(new Order { PaymentIntentId = "pi_abc" }, 100, Guid.NewGuid(), CancellationToken.None));
        await Assert.ThrowsAsync<ApiException>(() => Gateway(idle).RefundAsync(new Order { PaymentIntentId = null }, 100, Guid.NewGuid(), CancellationToken.None));
        Assert.Empty(idle.Calls);
    }
}

public sealed class AnalyticsTests(ApiFactory f) : IClassFixture<ApiFactory>
{
    [Fact]
    public async Task Totals_series_top_products_mix_and_return_rate_match_a_known_fixture()
    {
        var v = await f.NewVariant(50, 20000);
        var productId = await f.ProductIdOf(v);
        var a = await Buy(v, 1);
        var b = await Buy(v, 1);
        var c = await Buy(v, 2);
        await f.Db(async db =>
        {
            await db.Orders.Where(o => o.Id == b).ExecuteUpdateAsync(s => s
                .SetProperty(o => o.PaidAt, DateTimeOffset.UtcNow.AddDays(-40)).SetProperty(o => o.CreatedAt, DateTimeOffset.UtcNow.AddDays(-40)));
            await db.Orders.Where(o => o.Id == c).ExecuteUpdateAsync(s => s
                .SetProperty(o => o.PaidAt, DateTimeOffset.UtcNow.AddDays(-5)).SetProperty(o => o.RefundedCents, 1000));
            var order = await db.Orders.Include(o => o.Items).FirstAsync(o => o.Id == c);
            db.ReturnRequests.Add(new ReturnRequest
            {
                Number = "RT-T" + Guid.NewGuid().ToString("N")[..6], OrderId = c, UserId = order.UserId!.Value, Reason = "other",
                Items = { new ReturnItem { OrderItemId = order.Items[0].Id, Quantity = 1 } },
            });
            await db.SaveChangesAsync();
        });
        var totals = await f.Db(db => db.Orders.Where(o => o.Id == a || o.Id == b || o.Id == c).ToDictionaryAsync(o => o.Id, o => o.TotalCents));

        var staff = await f.Staff();
        var r30 = await staff.Get("/api/v1/admin/analytics?range=30d");
        r30.AssertStatus(HttpStatusCode.OK);
        Assert.Equal("30d", r30["range"].GetString());
        var t = r30["totals"];
        Assert.Equal(totals[a] + totals[c] - 1000, t.GetProperty("revenueCents").GetInt64());
        Assert.Equal(2, t.GetProperty("orders").GetInt32());
        Assert.Equal((totals[a] + totals[c] - 1000 + 1) / 2, t.GetProperty("aovCents").GetInt64());
        Assert.Equal(1000, t.GetProperty("refundedCents").GetInt64());
        Assert.Equal(1.0 / 3, t.GetProperty("returnRate").GetDouble(), 3);
        // The seeded customer plus the three buyers; staff and admin do not count.
        Assert.Equal(4, t.GetProperty("newCustomers").GetInt32());
        var prev = r30["previous"];
        Assert.Equal(1, prev.GetProperty("orders").GetInt32());
        Assert.Equal(totals[b], prev.GetProperty("revenueCents").GetInt64());
        Assert.Equal(0, prev.GetProperty("newCustomers").GetInt32());

        var series = r30["revenueSeries"].Array();
        Assert.Equal(30, series.Count);
        Assert.Equal(DateTime.UtcNow.ToString("yyyy-MM-dd"), series[^1].GetProperty("date").GetString());
        Assert.Equal(t.GetProperty("revenueCents").GetInt64(), series.Sum(s => s.GetProperty("cents").GetInt64()));
        Assert.Equal(2, series.Sum(s => s.GetProperty("orders").GetInt32()));
        Assert.Equal(28, series.Count(s => s.GetProperty("cents").GetInt64() == 0));

        var top = r30["topProducts"].Array();
        Assert.Equal(productId.ToString(), top[0].GetProperty("productId").GetString());
        Assert.Equal(3, top[0].GetProperty("units").GetInt32());
        Assert.Equal(60000, top[0].GetProperty("cents").GetInt64());
        Assert.Equal(60000, Assert.Single(r30["byCategory"].Array()).GetProperty("cents").GetInt64());
        Assert.Equal(2, r30["statusMix"].GetProperty("paid").GetInt32());
        Assert.Equal(8, r30["statusMix"].EnumerateObject().Count());

        var r12 = await staff.Get("/api/v1/admin/analytics?range=12m");
        var months = r12["revenueSeries"].Array();
        Assert.Equal(12, months.Count);
        Assert.Equal(DateTime.UtcNow.ToString("yyyy-MM-01"), months[^1].GetProperty("date").GetString());
        Assert.Equal(totals[a] + totals[b] + totals[c] - 1000, months.Sum(m => m.GetProperty("cents").GetInt64()));
        Assert.Equal(3, r12["totals"].GetProperty("orders").GetInt32());
        Assert.Equal(90, (await staff.Get("/api/v1/admin/analytics?range=90d"))["revenueSeries"].GetArrayLength());

        (await staff.Get("/api/v1/admin/analytics?range=7d")).AssertProblem(HttpStatusCode.BadRequest, "validation_failed");
        (await new Client(f).Get("/api/v1/admin/analytics")).AssertProblem(HttpStatusCode.Unauthorized, "unauthorized");
    }

    private async Task<Guid> Buy(Guid variant, int quantity) => (await f.Buyer(variant, quantity)).OrderId;
}

public sealed class CustomerAndAuditTests(ApiFactory f) : IClassFixture<ApiFactory>
{
    [Fact]
    public async Task Customers_list_aggregates_search_and_detail()
    {
        var v = await f.NewVariant(20, 20000);
        var (client, email, user) = await Kit.SignedIn(f);
        var userId = user.GetProperty("id").GetGuid();
        var first = await PayFor(client, v, email);
        var second = await PayFor(client, v, email);
        await client.AddToCart(v);
        (await client.Checkout(Kit.CheckoutBody(email: email))).AssertStatus(HttpStatusCode.Created);
        await f.Db(db => db.Orders.Where(o => o.Id == first).ExecuteUpdateAsync(s => s.SetProperty(o => o.RefundedCents, 1000)));
        await f.Db(async db =>
        {
            db.Addresses.Add(new Address { UserId = userId, Label = "Home", FullName = "A B", Line1 = "1 St", City = "Austin", Region = "TX", PostalCode = "78701", Country = "US", IsDefaultShipping = true });
            await db.SaveChangesAsync();
        });
        var totals = await f.Db(db => db.Orders.Where(o => o.Id == first || o.Id == second).SumAsync(o => o.TotalCents));

        var staff = await f.Staff();
        var list = await staff.Get($"/api/v1/admin/customers?q={Uri.EscapeDataString(email[..12])}");
        list.AssertStatus(HttpStatusCode.OK);
        var row = list.Items().Single(i => i.GetProperty("email").GetString() == email);
        Assert.Equal(2, row.GetProperty("ordersCount").GetInt32());
        Assert.Equal(totals - 1000, row.GetProperty("totalSpentCents").GetInt64());
        Assert.NotEqual(JsonValueKind.Null, row.GetProperty("lastOrderAt").ValueKind);
        Assert.False(row.GetProperty("deleted").GetBoolean());

        var everyone = await staff.Get("/api/v1/admin/customers?limit=48");
        Assert.DoesNotContain(everyone.Items(), i => i.GetProperty("email").GetString() is "admin@test.local" or "staff@test.local");
        var walked = await staff.WalkIds("/api/v1/admin/customers", 1);
        Assert.Contains(userId.ToString(), walked);
        Assert.Equal(walked.Count, walked.Distinct().Count());

        var detail = await staff.Get($"/api/v1/admin/customers/{userId}");
        detail.AssertStatus(HttpStatusCode.OK);
        Assert.Equal(email, detail["customer"].GetProperty("email").GetString());
        Assert.Single(detail["addresses"].Array());
        Assert.Equal(3, detail["orders"].GetArrayLength());
        Assert.Equal(0, detail["returns"].GetArrayLength());
        (await staff.Get($"/api/v1/admin/customers/{Guid.NewGuid()}")).AssertProblem(HttpStatusCode.NotFound, "not_found");
        (await client.Get("/api/v1/admin/customers")).AssertProblem(HttpStatusCode.Forbidden, "forbidden");
    }

    [Fact]
    public async Task Audit_is_admin_only_filters_and_pages()
    {
        var placed = await f.Paid();
        var admin = await f.Admin();
        (await admin.Post($"/api/v1/admin/orders/{placed.OrderId}/status", new { status = "fulfilled" })).AssertStatus(HttpStatusCode.OK);
        (await admin.Post($"/api/v1/admin/orders/{placed.OrderId}/shipment", new { carrier = "usps", trackingNumber = "9400" })).AssertStatus(HttpStatusCode.OK);

        (await (await f.Staff()).Get("/api/v1/admin/audit")).AssertProblem(HttpStatusCode.Forbidden, "forbidden");
        (await placed.Customer.Get("/api/v1/admin/audit")).AssertProblem(HttpStatusCode.Forbidden, "forbidden");

        var byEntity = await admin.Get($"/api/v1/admin/audit?entityType=order&q={Uri.EscapeDataString(placed.Number)}");
        byEntity.AssertStatus(HttpStatusCode.OK);
        var entries = byEntity.Items();
        Assert.Equal(["shipment.create", "order.status"], entries.Select(e => e.GetProperty("action").GetString()!));
        Assert.All(entries, e => Assert.Equal("admin@test.local", e.GetProperty("actor").GetString()));
        Assert.Equal("fulfilled", entries[1].GetProperty("changes").GetProperty("status")[1].GetString());

        var byActor = await admin.Get("/api/v1/admin/audit?actor=ADMIN@test.local&entityType=order");
        Assert.NotEmpty(byActor.Items());
        Assert.Empty((await admin.Get("/api/v1/admin/audit?actor=nobody@nowhere")).Items());

        var pages = await admin.WalkIds("/api/v1/admin/audit", 1);
        Assert.True(pages.Count >= 2);
        Assert.Equal(pages.Count, pages.Distinct().Count());
        (await admin.Get("/api/v1/admin/audit?cursor=garbage")).AssertProblem(HttpStatusCode.BadRequest, "validation_failed");
    }

    private async Task<Guid> PayFor(Client client, Guid variant, string email)
    {
        var (_, order) = await f.PlaceOrderAs(client, variant, 1, email);
        (await client.PayFake(order.Body)).AssertStatus(HttpStatusCode.OK);
        return order["orderId"].GetGuid();
    }
}

public sealed class DemoSeedTests(ApiFactory f) : IClassFixture<ApiFactory>
{
    private async Task RunSeed()
    {
        await using var scope = f.Services.CreateAsyncScope();
        await DemoHistorySeeder.RunAsync(scope.ServiceProvider, f.Services.GetRequiredService<IConfiguration>(), NullLogger.Instance);
    }

    [Fact]
    public async Task Seeds_the_customer_story_and_the_shoppers_once_and_leaves_everyone_else_alone()
    {
        var (_, strangerEmail, stranger) = await Kit.SignedIn(f);
        var strangerId = stranger.GetProperty("id").GetGuid();
        var stock = await f.Db(db => db.ProductVariants.SumAsync(v => v.StockOnHand));

        await RunSeed();
        var snapshot = await Snapshot(strangerId);
        await RunSeed();
        Assert.Equal(snapshot, await Snapshot(strangerId));

        await f.Db(async db =>
        {
            var customer = await db.Users.SingleAsync(u => u.Email == "customer@test.local");
            var addresses = await db.Addresses.Where(a => a.UserId == customer.Id).ToListAsync();
            Assert.Equal(2, addresses.Count);
            Assert.Single(addresses, a => a.IsDefaultShipping);
            var orders = await db.Orders.Where(o => o.UserId == customer.Id).Include(o => o.Events).ToListAsync();
            Assert.Equal(["delivered", "paid", "shipped"], orders.Select(o => o.Status).Order());
            Assert.All(orders, o => Assert.InRange(o.CreatedAt, DateTimeOffset.UtcNow.AddDays(-41), DateTimeOffset.UtcNow));
            var shipments = await db.Shipments.Include(s => s.Events).Where(s => s.Order.UserId == customer.Id).ToListAsync();
            Assert.Equal(2, shipments.Count);
            Assert.Contains(shipments, s => s.Events.Any(e => e.Status == "delivered"));
            Assert.Equal("approved", await db.ReturnRequests.Where(r => r.UserId == customer.Id).Select(r => r.Status).SingleAsync());
            Assert.Equal(2, await db.WishlistItems.CountAsync(w => w.UserId == customer.Id));

            var shopperIds = await db.Users.Where(u => u.Email!.StartsWith("demo") && u.Email.EndsWith("@varno.test")).Select(u => u.Id).ToListAsync();
            Assert.Equal(6, shopperIds.Count);
            var bulk = await db.Orders.Where(o => shopperIds.Contains(o.UserId!.Value)).ToListAsync();
            Assert.Equal(40, bulk.Count);
            Assert.True(bulk.Min(o => o.CreatedAt) < DateTimeOffset.UtcNow.AddMonths(-9));
            Assert.All(bulk, o => Assert.NotNull(o.PaidAt));
        });

        Assert.Equal(stock, await f.Db(db => db.ProductVariants.SumAsync(v => v.StockOnHand)));
        Assert.Equal(0, await f.Db(db => db.Orders.CountAsync(o => o.UserId == strangerId)));
        Assert.Equal(0, await f.Db(db => db.Addresses.CountAsync(a => a.UserId == strangerId)));
        Assert.Equal(0, await f.Db(db => db.WishlistItems.CountAsync(w => w.UserId == strangerId)));
        Assert.NotNull(strangerEmail);

        // The demo data shows up in the admin analytics.
        var r12 = await (await f.Admin()).Get("/api/v1/admin/analytics?range=12m");
        Assert.True(r12["totals"].GetProperty("orders").GetInt32() >= 40);
        Assert.True(r12["revenueSeries"].Array().Count(m => m.GetProperty("cents").GetInt64() > 0) >= 6);
    }

    private Task<(int Users, int Orders, int Returns, int Refunds, int Shipments)> Snapshot(Guid _) => f.Db(async db =>
        (await db.Users.CountAsync(), await db.Orders.CountAsync(), await db.ReturnRequests.CountAsync(), await db.Refunds.CountAsync(), await db.Shipments.CountAsync()));
}
