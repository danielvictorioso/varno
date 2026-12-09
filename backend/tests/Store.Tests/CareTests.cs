using System.Net;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Store.Api.Domain;

namespace Store.Tests;

[Collection("api")]
public sealed class WishlistTests(ApiFactory f)
{
    [Fact]
    public async Task Put_is_idempotent_lists_newest_first_and_delete_removes()
    {
        var (c, _, _) = await Kit.SignedIn(f);
        var a = await f.ProductIdOf(await f.NewVariant(1));
        var b = await f.ProductIdOf(await f.NewVariant(1));
        (await c.Put($"/api/v1/wishlist/{a}", new { })).AssertStatus(HttpStatusCode.NoContent);
        await Task.Delay(20);
        (await c.Put($"/api/v1/wishlist/{b}", new { })).AssertStatus(HttpStatusCode.NoContent);
        (await c.Put($"/api/v1/wishlist/{b}", new { })).AssertStatus(HttpStatusCode.NoContent);

        var list = await c.Get("/api/v1/wishlist");
        list.AssertStatus(HttpStatusCode.OK);
        Assert.Equal([b.ToString(), a.ToString()], list.Body.Array().Select(p => p.GetProperty("id").GetString()!));
        Assert.Equal([b.ToString(), a.ToString()], (await c.Get("/api/v1/wishlist/ids")).Body.Array().Select(p => p.GetString()!));

        (await c.Delete($"/api/v1/wishlist/{b}")).AssertStatus(HttpStatusCode.NoContent);
        (await c.Delete($"/api/v1/wishlist/{b}")).AssertStatus(HttpStatusCode.NoContent);
        Assert.Equal([a.ToString()], (await c.Get("/api/v1/wishlist/ids")).Body.Array().Select(p => p.GetString()!));
    }

    [Fact]
    public async Task The_101st_product_is_refused_but_re_adding_an_existing_one_is_fine()
    {
        var (c, _, user) = await Kit.SignedIn(f);
        var userId = user.GetProperty("id").GetGuid();
        await f.Db(async db =>
        {
            var ids = await db.Products.Where(p => p.Status == ProductStatus.Active).OrderBy(p => p.Id).Select(p => p.Id).Take(100).ToListAsync();
            while (ids.Count < 100)
            {
                ids.Add(await f.ProductIdOf(await f.NewVariant(1)));
            }

            db.WishlistItems.AddRange(ids.Select(id => new WishlistItem { UserId = userId, ProductId = id }));
            await db.SaveChangesAsync();
        });
        var extra = await f.ProductIdOf(await f.NewVariant(1));
        (await c.Put($"/api/v1/wishlist/{extra}", new { })).AssertProblem((HttpStatusCode)422, "wishlist_limit");
        var existing = (await c.Get("/api/v1/wishlist/ids")).Body.Array()[0].GetGuid();
        (await c.Put($"/api/v1/wishlist/{existing}", new { })).AssertStatus(HttpStatusCode.NoContent);
        Assert.Equal(100, (await c.Get("/api/v1/wishlist/ids")).Body.GetArrayLength());
    }

    [Fact]
    public async Task Unknown_product_is_404_and_signed_out_is_401()
    {
        var (c, _, _) = await Kit.SignedIn(f);
        (await c.Put($"/api/v1/wishlist/{Guid.NewGuid()}", new { })).AssertProblem(HttpStatusCode.NotFound, "not_found");
        (await new Client(f).Get("/api/v1/wishlist")).AssertProblem(HttpStatusCode.Unauthorized, "unauthorized");
    }
}

[Collection("api")]
public sealed class ShipmentTests(ApiFactory f)
{
    [Fact]
    public async Task Shipping_needs_a_fulfilled_order_then_tracks_and_delivers_with_emails()
    {
        var placed = await f.Paid();
        var admin = await f.Admin();
        var body = new { carrier = "fedex", trackingNumber = "7712 3456 7890", estimatedDelivery = "2030-01-15" };
        (await admin.Post($"/api/v1/admin/orders/{placed.OrderId}/shipment", body)).AssertProblem(HttpStatusCode.Conflict, "invalid_status_transition");
        (await admin.Post($"/api/v1/admin/orders/{placed.OrderId}/status", new { status = "fulfilled" })).AssertStatus(HttpStatusCode.OK);
        (await admin.Post($"/api/v1/admin/orders/{placed.OrderId}/shipment", new { carrier = "pigeon", trackingNumber = "x" })).AssertProblem(HttpStatusCode.BadRequest, "validation_failed");

        var shipped = await admin.Post($"/api/v1/admin/orders/{placed.OrderId}/shipment", body);
        shipped.AssertStatus(HttpStatusCode.OK);
        Assert.Equal("shipped", shipped["status"].GetString());
        var shipment = shipped["shipment"];
        Assert.Equal("fedex", shipment.GetProperty("carrier").GetString());
        Assert.Equal("https://www.fedex.com/fedextrack/?trknbr=7712%203456%207890", shipment.GetProperty("trackingUrl").GetString());
        Assert.Equal("2030-01-15", shipment.GetProperty("estimatedDelivery").GetString());
        Assert.Equal(["label_created"], shipment.GetProperty("events").Array().Select(e => e.GetProperty("status").GetString()!));
        Assert.Contains("shipped", shipped["events"].Array().Select(e => e.GetProperty("status").GetString()));
        Assert.Equal(1, await f.Emails("order_shipped", placed.CheckoutEmail));
        Assert.Equal(1, await f.Db(db => db.AuditLog.CountAsync(a => a.Action == "shipment.create" && a.EntityId == placed.OrderId.ToString())));

        // Second shipment is refused: the order is no longer fulfilled.
        (await admin.Post($"/api/v1/admin/orders/{placed.OrderId}/shipment", body)).AssertProblem(HttpStatusCode.Conflict, "invalid_status_transition");

        var transit = await admin.Post($"/api/v1/admin/orders/{placed.OrderId}/shipment/events", new { status = "in_transit", location = "Dallas, TX", note = "Departed facility" });
        Assert.Equal("shipped", transit["status"].GetString());
        Assert.Equal(JsonValueKind.Null, transit["returnableUntil"].ValueKind);
        Assert.Equal(0, await f.Emails("order_delivered", placed.CheckoutEmail));

        var delivered = await admin.Post($"/api/v1/admin/orders/{placed.OrderId}/shipment/events", new { status = "delivered", location = "Austin, TX" });
        delivered.AssertStatus(HttpStatusCode.OK);
        Assert.Equal("delivered", delivered["status"].GetString());
        Assert.Equal(["label_created", "in_transit", "delivered"], delivered["shipment"].GetProperty("events").Array().Select(e => e.GetProperty("status").GetString()!));
        Assert.Equal(1, await f.Emails("order_delivered", placed.CheckoutEmail));
        var until = delivered["returnableUntil"].GetDateTimeOffset();
        Assert.InRange((until - DateTimeOffset.UtcNow).TotalDays, 29.9, 30.1);

        var customerView = await placed.Customer.Get($"/api/v1/orders/{placed.Number}");
        Assert.Equal("delivered", customerView["status"].GetString());
        Assert.Equal(0, customerView["refundedCents"].GetInt32());
        Assert.Equal(1, customerView["items"].Array()[0].GetProperty("returnableQuantity").GetInt32());
    }

    [Fact]
    public async Task Tracking_urls_exist_for_every_carrier_and_events_need_a_shipment()
    {
        var unshipped = await f.Fulfilled();
        var admin = await f.Admin();
        (await admin.Post($"/api/v1/admin/orders/{unshipped.OrderId}/shipment/events", new { status = "in_transit" })).AssertProblem(HttpStatusCode.NotFound, "not_found");
        foreach (var (carrier, host) in new[] { ("ups", "ups.com"), ("usps", "usps.com"), ("dhl", "dhl.com") })
        {
            var placed = await f.Fulfilled();
            var shipped = await admin.Post($"/api/v1/admin/orders/{placed.OrderId}/shipment", new { carrier, trackingNumber = "ABC123" });
            Assert.Contains(host, shipped["shipment"].GetProperty("trackingUrl").GetString());
            Assert.Contains("ABC123", shipped["shipment"].GetProperty("trackingUrl").GetString());
        }
    }

    [Fact]
    public async Task Staff_can_ship_and_a_customer_cannot()
    {
        var placed = await f.Fulfilled();
        var body = new { carrier = "ups", trackingNumber = "1Z1" };
        (await placed.Customer.Post($"/api/v1/admin/orders/{placed.OrderId}/shipment", body)).AssertProblem(HttpStatusCode.Forbidden, "forbidden");
        (await (await f.Staff()).Post($"/api/v1/admin/orders/{placed.OrderId}/shipment", body)).AssertStatus(HttpStatusCode.OK);
    }
}

[Collection("api")]
public sealed class ReturnTests(ApiFactory f)
{
    [Fact]
    public async Task An_order_that_is_not_delivered_cannot_be_returned()
    {
        var placed = await f.Shipped();
        (await placed.RequestReturn()).AssertProblem(HttpStatusCode.Conflict, "return_not_allowed");
    }

    [Fact]
    public async Task The_window_closes_30_days_after_delivery()
    {
        var placed = await f.Delivered();
        await f.SetEventTime(placed.OrderId, "delivered", TimeSpan.FromDays(31));
        (await placed.RequestReturn()).AssertProblem(HttpStatusCode.Conflict, "return_not_allowed");
        await f.SetEventTime(placed.OrderId, "delivered", TimeSpan.FromDays(29));
        (await placed.RequestReturn()).AssertStatus(HttpStatusCode.Created);
    }

    [Fact]
    public async Task Quantity_above_what_is_left_is_refused_and_returnable_quantity_tracks_it()
    {
        var placed = await f.Delivered(quantity: 3);
        (await placed.RequestReturn(quantity: 4)).AssertProblem(HttpStatusCode.Conflict, "return_not_allowed");
        var first = await placed.RequestReturn(quantity: 2);
        first.AssertStatus(HttpStatusCode.Created);
        (await placed.RequestReturn(quantity: 2)).AssertProblem(HttpStatusCode.Conflict, "return_not_allowed");

        var order = await placed.Customer.Get($"/api/v1/orders/{placed.Number}");
        Assert.Equal(1, order["items"].Array()[0].GetProperty("returnableQuantity").GetInt32());
        Assert.Equal([first["number"].GetString()], order["returns"].Array().Select(r => r.GetProperty("number").GetString()));

        // Cancelling frees the units again.
        (await placed.Customer.Post($"/api/v1/returns/{first["number"].GetString()}/cancel")).AssertStatus(HttpStatusCode.OK);
        (await placed.RequestReturn(quantity: 3)).AssertStatus(HttpStatusCode.Created);
    }

    [Fact]
    public async Task Validation_and_ownership()
    {
        var placed = await f.Delivered();
        var itemId = await placed.FirstItemId();
        var url = $"/api/v1/orders/{placed.Number}/returns";
        (await placed.Customer.Post(url, new { reason = "bored", items = new[] { new { orderItemId = itemId, quantity = 1 } } }, Guid.NewGuid().ToString())).AssertProblem(HttpStatusCode.BadRequest, "validation_failed");
        (await placed.Customer.Post(url, new { reason = "other", items = Array.Empty<object>() }, Guid.NewGuid().ToString())).AssertProblem(HttpStatusCode.BadRequest, "validation_failed");
        (await placed.Customer.Post(url, new { reason = "other", items = new[] { new { orderItemId = Guid.NewGuid(), quantity = 1 } } }, Guid.NewGuid().ToString())).AssertProblem(HttpStatusCode.BadRequest, "validation_failed");
        (await placed.Customer.Post(url, new { reason = "other", items = new[] { new { orderItemId = itemId, quantity = 1 } } })).AssertProblem(HttpStatusCode.BadRequest, "validation_failed");

        var (stranger, _, _) = await Kit.SignedIn(f);
        (await stranger.Post(url, new { reason = "other", items = new[] { new { orderItemId = itemId, quantity = 1 } } }, Guid.NewGuid().ToString())).AssertProblem(HttpStatusCode.NotFound, "not_found");
        var made = await placed.RequestReturn();
        (await stranger.Get($"/api/v1/returns/{made["number"].GetString()}")).AssertProblem(HttpStatusCode.NotFound, "not_found");
    }

    [Fact]
    public async Task The_same_idempotency_key_creates_one_return()
    {
        var placed = await f.Delivered(quantity: 2);
        var key = Guid.NewGuid().ToString();
        var one = await placed.RequestReturn(key: key);
        var two = await placed.RequestReturn(key: key);
        one.AssertStatus(HttpStatusCode.Created);
        two.AssertStatus(HttpStatusCode.Created);
        Assert.Equal(one["number"].GetString(), two["number"].GetString());
        Assert.StartsWith("RT-", one["number"].GetString());
        Assert.Equal(1, await f.Db(db => db.ReturnRequests.CountAsync(r => r.OrderId == placed.OrderId)));
        Assert.Equal(1, await f.Emails("return_requested", placed.CheckoutEmail));
    }

    [Fact]
    public async Task Lifecycle_request_approve_receive_restocks_and_each_step_emails()
    {
        var placed = await f.Delivered(quantity: 2);
        var stockAfterSale = (await f.Variant(placed.VariantId)).StockOnHand;
        var made = await placed.RequestReturn(quantity: 2);
        made.AssertStatus(HttpStatusCode.Created);
        var id = made["id"].GetGuid();
        Assert.Equal("requested", made["status"].GetString());
        Assert.Equal(2, made["items"].Array()[0].GetProperty("quantity").GetInt32());
        Assert.Equal(0, made["refundCents"].GetInt32());

        var admin = await f.Admin();
        var queue = await admin.Get("/api/v1/admin/returns?status=requested");
        queue.AssertStatus(HttpStatusCode.OK);
        Assert.Contains(id.ToString(), queue.Ids());
        Assert.Equal(placed.CheckoutEmail, queue.Items().First(i => i.GetProperty("id").GetGuid() == id).GetProperty("email").GetString());

        (await admin.Post($"/api/v1/admin/returns/{id}/status", new { status = "received" })).AssertProblem(HttpStatusCode.Conflict, "invalid_status_transition");
        (await admin.Post($"/api/v1/admin/returns/{id}/status", new { status = "refunded" })).AssertProblem(HttpStatusCode.BadRequest, "validation_failed");
        var approved = await (await f.Staff()).Post($"/api/v1/admin/returns/{id}/status", new { status = "approved", resolutionNote = "Send it back." });
        approved.AssertStatus(HttpStatusCode.OK);
        Assert.Equal("approved", approved["status"].GetString());
        Assert.Equal("Send it back.", approved["resolutionNote"].GetString());
        Assert.Equal(stockAfterSale, (await f.Variant(placed.VariantId)).StockOnHand);

        (await admin.Post($"/api/v1/admin/returns/{id}/status", new { status = "received" })).AssertStatus(HttpStatusCode.OK);
        Assert.Equal(stockAfterSale + 2, (await f.Variant(placed.VariantId)).StockOnHand);
        (await admin.Post($"/api/v1/admin/returns/{id}/status", new { status = "received" })).AssertProblem(HttpStatusCode.Conflict, "invalid_status_transition");
        Assert.Equal(stockAfterSale + 2, (await f.Variant(placed.VariantId)).StockOnHand);
        Assert.Equal(2, await f.Emails("return_update", placed.CheckoutEmail));

        var mine = await placed.Customer.Get("/api/v1/returns");
        Assert.Contains(id.ToString(), mine.Ids());
        Assert.Equal("received", (await placed.Customer.Get($"/api/v1/returns/{made["number"].GetString()}"))["status"].GetString());
        (await placed.Customer.Post($"/api/v1/returns/{made["number"].GetString()}/cancel")).AssertProblem(HttpStatusCode.Conflict, "invalid_status_transition");
    }

    [Fact]
    public async Task A_rejected_return_does_not_restock_and_a_requested_one_can_be_cancelled()
    {
        var placed = await f.Delivered();
        var stock = (await f.Variant(placed.VariantId)).StockOnHand;
        var made = await placed.RequestReturn();
        var admin = await f.Admin();
        (await admin.Post($"/api/v1/admin/returns/{made["id"].GetGuid()}/status", new { status = "rejected", resolutionNote = "Worn." })).AssertStatus(HttpStatusCode.OK);
        Assert.Equal(stock, (await f.Variant(placed.VariantId)).StockOnHand);

        var second = await placed.RequestReturn();
        var cancelled = await placed.Customer.Post($"/api/v1/returns/{second["number"].GetString()}/cancel");
        cancelled.AssertStatus(HttpStatusCode.OK);
        Assert.Equal("cancelled", cancelled["status"].GetString());
    }
}

[Collection("api")]
public sealed class RefundTests(ApiFactory f)
{
    private static string Url(Guid orderId) => $"/api/v1/admin/orders/{orderId}/refunds";

    [Fact]
    public async Task Partial_then_exceeding_then_full_refund_updates_the_order()
    {
        var placed = await f.Delivered();
        var admin = await f.Admin();
        var total = (await placed.Customer.Get($"/api/v1/orders/{placed.Number}"))["totalCents"].GetInt32();

        var partial = await admin.Post(Url(placed.OrderId), new { amountCents = 5000, reason = "Scratch on the crystal" }, Guid.NewGuid().ToString());
        partial.AssertStatus(HttpStatusCode.Created);
        Assert.Equal(5000, partial["amountCents"].GetInt32());
        Assert.Equal("fake", partial["provider"].GetString());
        Assert.Equal("succeeded", partial["status"].GetString());
        Assert.Equal(JsonValueKind.Null, partial["returnNumber"].ValueKind);

        var order = await admin.Get($"/api/v1/admin/orders/{placed.OrderId}");
        Assert.Equal(5000, order["refundedCents"].GetInt32());
        Assert.Equal("delivered", order["status"].GetString());
        Assert.Equal(1, order["refunds"].GetArrayLength());
        Assert.Equal(1, await f.Emails("refund_issued", placed.CheckoutEmail));

        (await admin.Post(Url(placed.OrderId), new { amountCents = total - 5000 + 1, reason = "Too much" }, Guid.NewGuid().ToString())).AssertProblem(HttpStatusCode.Conflict, "refund_exceeds");
        Assert.Equal(1, (await admin.Get($"/api/v1/admin/orders/{placed.OrderId}"))["refunds"].GetArrayLength());

        (await admin.Post(Url(placed.OrderId), new { amountCents = total - 5000, reason = "The rest" }, Guid.NewGuid().ToString())).AssertStatus(HttpStatusCode.Created);
        var full = await admin.Get($"/api/v1/admin/orders/{placed.OrderId}");
        Assert.Equal("refunded", full["status"].GetString());
        Assert.Equal(total, full["refundedCents"].GetInt32());
        Assert.Contains("refunded", full["events"].Array().Select(e => e.GetProperty("status").GetString()));
        (await admin.Post(Url(placed.OrderId), new { amountCents = 1, reason = "More" }, Guid.NewGuid().ToString())).AssertProblem(HttpStatusCode.Conflict, "refund_exceeds");
        Assert.Equal(1, (await admin.Get("/api/v1/admin/summary"))["ordersByStatus"].GetProperty("refunded").GetInt32());
        Assert.Equal(2, await f.Db(db => db.AuditLog.CountAsync(a => a.Action == "refund.create" && a.EntityId == placed.OrderId.ToString())));
    }

    [Fact]
    public async Task A_refund_linked_to_a_return_marks_it_refunded()
    {
        var placed = await f.Delivered();
        var made = await placed.RequestReturn();
        var admin = await f.Admin();
        var id = made["id"].GetGuid();
        (await admin.Post($"/api/v1/admin/returns/{id}/status", new { status = "approved" })).AssertStatus(HttpStatusCode.OK);
        (await admin.Post($"/api/v1/admin/returns/{id}/status", new { status = "received" })).AssertStatus(HttpStatusCode.OK);

        (await admin.Post(Url(placed.OrderId), new { amountCents = 1000, reason = "x", returnId = Guid.NewGuid() }, Guid.NewGuid().ToString())).AssertProblem(HttpStatusCode.BadRequest, "validation_failed");
        var refund = await admin.Post(Url(placed.OrderId), new { amountCents = 20000, reason = "Returned in full", returnId = id }, Guid.NewGuid().ToString());
        refund.AssertStatus(HttpStatusCode.Created);
        Assert.Equal(made["number"].GetString(), refund["returnNumber"].GetString());

        var mine = await placed.Customer.Get($"/api/v1/returns/{made["number"].GetString()}");
        Assert.Equal("refunded", mine["status"].GetString());
        Assert.Equal(20000, mine["refundCents"].GetInt32());
    }

    [Fact]
    public async Task Replaying_the_idempotency_key_refunds_once()
    {
        var placed = await f.Delivered();
        var admin = await f.Admin();
        var key = Guid.NewGuid().ToString();
        var one = await admin.Post(Url(placed.OrderId), new { amountCents = 3000, reason = "Goodwill" }, key);
        var two = await admin.Post(Url(placed.OrderId), new { amountCents = 3000, reason = "Goodwill" }, key);
        one.AssertStatus(HttpStatusCode.Created);
        two.AssertStatus(HttpStatusCode.Created);
        Assert.Equal(one["id"].GetString(), two["id"].GetString());
        Assert.Equal(3000, (await admin.Get($"/api/v1/admin/orders/{placed.OrderId}"))["refundedCents"].GetInt32());
        (await admin.Post(Url(placed.OrderId), new { amountCents = 4000, reason = "Goodwill" }, key)).AssertProblem(HttpStatusCode.Conflict, "idempotency_conflict");
        (await admin.Post(Url(placed.OrderId), new { amountCents = 100, reason = "No key" })).AssertProblem(HttpStatusCode.BadRequest, "validation_failed");
    }

    [Fact]
    public async Task Staff_and_customers_cannot_refund_and_validation_applies()
    {
        var placed = await f.Delivered();
        var body = new { amountCents = 1000, reason = "Nope" };
        (await (await f.Staff()).Post(Url(placed.OrderId), body, Guid.NewGuid().ToString())).AssertProblem(HttpStatusCode.Forbidden, "forbidden");
        (await placed.Customer.Post(Url(placed.OrderId), body, Guid.NewGuid().ToString())).AssertProblem(HttpStatusCode.Forbidden, "forbidden");
        var admin = await f.Admin();
        (await admin.Post(Url(placed.OrderId), new { amountCents = 0, reason = "Zero" }, Guid.NewGuid().ToString())).AssertProblem(HttpStatusCode.BadRequest, "validation_failed");
        (await admin.Post(Url(placed.OrderId), new { amountCents = 5, reason = "" }, Guid.NewGuid().ToString())).AssertProblem(HttpStatusCode.BadRequest, "validation_failed");
        (await admin.Post(Url(Guid.NewGuid()), body, Guid.NewGuid().ToString())).AssertProblem(HttpStatusCode.NotFound, "not_found");

        var unpaid = await Unpaid(f);
        (await admin.Post(Url(unpaid), body, Guid.NewGuid().ToString())).AssertProblem(HttpStatusCode.Conflict, "invalid_status_transition");

        // Staff may still read the refunds of an order.
        (await (await f.Staff()).Get($"/api/v1/admin/orders/{placed.OrderId}")).AssertStatus(HttpStatusCode.OK);
    }

    private static async Task<Guid> Unpaid(ApiFactory f)
    {
        var v = await f.NewVariant(2);
        var c = new Client(f);
        await c.AddToCart(v);
        return (await c.Checkout())["orderId"].GetGuid();
    }
}


public sealed class RefundFailureTests(FailingRefundFactory f) : IClassFixture<FailingRefundFactory>
{
    [Fact]
    public async Task A_refused_refund_keeps_a_failed_row_releases_the_amount_and_returns_502()
    {
        var placed = await f.Delivered();
        var admin = await f.Admin();
        var key = Guid.NewGuid().ToString();
        var reply = await admin.Post($"/api/v1/admin/orders/{placed.OrderId}/refunds", new { amountCents = 4000, reason = "Test" }, key);
        reply.AssertProblem(HttpStatusCode.BadGateway, "refund_failed");

        var rows = await f.Db(db => db.Refunds.Where(r => r.OrderId == placed.OrderId).Select(r => new { r.Status, r.AmountCents }).ToListAsync());
        Assert.Equal([("failed", 4000)], rows.Select(r => (r.Status, r.AmountCents)));
        var order = await admin.Get($"/api/v1/admin/orders/{placed.OrderId}");
        Assert.Equal(0, order["refundedCents"].GetInt32());
        Assert.Equal("delivered", order["status"].GetString());
        Assert.Equal("failed", order["refunds"].Array()[0].GetProperty("status").GetString());
        Assert.Equal(0, await f.Emails("refund_issued", placed.CheckoutEmail));

        // The key was released, so the admin can retry and the amount is available again.
        reply = await admin.Post($"/api/v1/admin/orders/{placed.OrderId}/refunds", new { amountCents = 4000, reason = "Test" }, key);
        reply.AssertProblem(HttpStatusCode.BadGateway, "refund_failed");
    }
}

public sealed class FailingRefundFactory : ApiFactory
{
    protected override void ConfigureWebHost(Microsoft.AspNetCore.Hosting.IWebHostBuilder builder)
    {
        base.ConfigureWebHost(builder);
        builder.ConfigureServices(services =>
        {
            services.AddScoped<Store.Api.Features.Payments.IPaymentGateway, RefusingGateway>();
        });
    }

    private sealed class RefusingGateway : Store.Api.Features.Payments.IPaymentGateway
    {
        public string Provider => "fake";

        public string? PublishableKey => null;

        public Task<Store.Api.Features.Payments.PaymentInit> CreateAsync(Order order, CancellationToken ct) =>
            Task.FromResult(new Store.Api.Features.Payments.PaymentInit("fake", null, null, null));

        public Task<Store.Api.Features.Payments.RefundResult> RefundAsync(Order order, int amountCents, Guid refundId, CancellationToken ct) =>
            throw new Store.Api.Infrastructure.ApiException(Store.Api.Infrastructure.ProblemCodes.RefundFailed, "refused");
    }
}
