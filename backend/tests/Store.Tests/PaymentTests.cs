using System.Net;
using System.Security.Cryptography;
using System.Text;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Store.Api.Features.Payments;

namespace Store.Tests;

[Collection("api")]
public sealed class FakePaymentTests(ApiFactory f)
{
    [Fact]
    public async Task Card_4242_pays_commits_stock_and_converts_the_cart()
    {
        var v = await f.NewVariant(5);
        var (client, order) = await f.PlaceOrder(v, 2);
        var paid = await client.PayFake(order.Body);
        paid.AssertStatus(HttpStatusCode.OK);
        Assert.Equal("paid", paid["status"].GetString());
        Assert.Equal(order["number"].GetString(), paid["number"].GetString());
        Assert.NotEqual(System.Text.Json.JsonValueKind.Null, paid["paidAt"].ValueKind);
        Assert.Equal(System.Text.Json.JsonValueKind.Null, paid["reservationExpiresAt"].ValueKind);

        var variant = await f.Variant(v);
        Assert.Equal(3, variant.StockOnHand);
        Assert.Equal(0, variant.StockReserved);
        var cartStatus = await f.Db(db => db.Carts.Where(c => c.Items.Any(i => i.VariantId == v)).Select(c => c.Status).SingleAsync());
        Assert.Equal("converted", cartStatus);
        Assert.Equal(["pending_payment", "paid"], paid["events"].EnumerateArray().Select(e => e.GetProperty("status").GetString()!).ToArray());
        Assert.Equal(0, (await client.Get("/api/v1/cart"))["itemCount"].GetInt32());
    }

    [Fact]
    public async Task Paying_twice_is_harmless()
    {
        var v = await f.NewVariant(5);
        var (client, order) = await f.PlaceOrder(v, 1);
        (await client.PayFake(order.Body)).AssertStatus(HttpStatusCode.OK);
        (await client.PayFake(order.Body)).AssertStatus(HttpStatusCode.OK);
        Assert.Equal(4, (await f.Variant(v)).StockOnHand);
    }

    [Fact]
    public async Task Card_4000_is_declined_and_the_reservation_stays()
    {
        var v = await f.NewVariant(5);
        var (client, order) = await f.PlaceOrder(v, 1);
        (await client.PayFake(order.Body, "4000000000000002")).AssertProblem((HttpStatusCode)402, "payment_declined");
        Assert.Equal(1, (await f.Variant(v)).StockReserved);
        (await client.PayFake(order.Body)).AssertStatus(HttpStatusCode.OK);
    }

    [Fact]
    public async Task Wrong_access_token_or_unknown_order_is_not_found()
    {
        var v = await f.NewVariant(5);
        var (client, order) = await f.PlaceOrder(v, 1);
        var id = order["orderId"].GetString();
        (await client.Post($"/api/v1/payments/fake/{id}", new { accessToken = "wrong", cardNumber = "4242424242424242" })).AssertProblem(HttpStatusCode.NotFound, "not_found");
        (await client.Post($"/api/v1/payments/fake/{id}", new { cardNumber = "4242424242424242" })).AssertProblem(HttpStatusCode.NotFound, "not_found");
        (await client.Post($"/api/v1/payments/fake/{Guid.NewGuid()}", new { accessToken = order["accessToken"].GetString(), cardNumber = "4242424242424242" })).AssertProblem(HttpStatusCode.NotFound, "not_found");
        Assert.Equal("pending_payment", await f.Db(db => db.Orders.Where(o => o.Id == order["orderId"].GetGuid()).Select(o => o.Status).SingleAsync()));
    }

    [Fact]
    public async Task Lapsed_reservation_is_gone_even_before_the_sweeper_runs()
    {
        var v = await f.NewVariant(5);
        var (client, order) = await f.PlaceOrder(v, 1);
        await f.Db(db => db.Database.ExecuteSqlInterpolatedAsync(
            $"UPDATE orders SET reservation_expires_at = now() - interval '1 second' WHERE id = {order["orderId"].GetGuid()}"));
        (await client.PayFake(order.Body)).AssertProblem(HttpStatusCode.Gone, "reservation_expired");
    }

    [Fact]
    public async Task Expired_order_cannot_be_paid()
    {
        var v = await f.NewVariant(5);
        var (client, order) = await f.PlaceOrder(v, 1);
        await f.Db(db => db.Database.ExecuteSqlInterpolatedAsync(
            $"UPDATE orders SET reservation_expires_at = now() - interval '1 second' WHERE id = {order["orderId"].GetGuid()}"));
        await f.Services.GetRequiredService<ReservationSweeper>().SweepOnceAsync();
        (await client.PayFake(order.Body)).AssertProblem(HttpStatusCode.Gone, "reservation_expired");
    }
}

[Collection("api")]
public sealed class WebhookTests(ApiFactory f)
{
    private static string Payload(string eventId, string type, Guid orderId, string intent = "pi_test_1") =>
        System.Text.Json.JsonSerializer.Serialize(new
        {
            id = eventId, @object = "event", created = 1700000000, livemode = false, type,
            data = new { @object = new { id = intent, @object = "payment_intent", amount = 100, metadata = new { order_id = orderId.ToString() } } },
        });

    private static Dictionary<string, string> Sign(string payload, string secret = ApiFactory.WebhookSecret)
    {
        var ts = DateTimeOffset.UtcNow.ToUnixTimeSeconds();
        var mac = Convert.ToHexStringLower(HMACSHA256.HashData(Encoding.UTF8.GetBytes(secret), Encoding.UTF8.GetBytes($"{ts}.{payload}")));
        return new() { ["Stripe-Signature"] = $"t={ts},v1={mac}" };
    }

    private Task<Reply> Send(string payload, Dictionary<string, string>? headers = null) =>
        new Client(f, csrf: false).Send(HttpMethod.Post, "/api/v1/webhooks/stripe", payload, headers: headers ?? Sign(payload));

    [Fact]
    public async Task Bad_or_missing_signature_is_a_400_and_changes_nothing()
    {
        var v = await f.NewVariant(5);
        var (_, order) = await f.PlaceOrder(v, 1);
        var payload = Payload("evt_bad", "payment_intent.succeeded", order["orderId"].GetGuid());
        (await Send(payload, new() { ["Stripe-Signature"] = "t=1,v1=deadbeef" })).AssertProblem(HttpStatusCode.BadRequest, "validation_failed");
        (await Send(payload, new())).AssertProblem(HttpStatusCode.BadRequest, "validation_failed");
        (await Send(payload, Sign(payload, "whsec_other"))).AssertProblem(HttpStatusCode.BadRequest, "validation_failed");
        Assert.Equal("pending_payment", await f.Db(db => db.Orders.Where(o => o.Id == order["orderId"].GetGuid()).Select(o => o.Status).SingleAsync()));
        Assert.Equal(0, await f.Db(db => db.StripeEvents.CountAsync(e => e.Id == "evt_bad")));
    }

    [Fact]
    public async Task Succeeded_marks_paid_once_and_duplicates_are_ignored()
    {
        var v = await f.NewVariant(5);
        var (_, order) = await f.PlaceOrder(v, 2);
        var id = order["orderId"].GetGuid();
        var payload = Payload("evt_ok_" + id.ToString("N"), "payment_intent.succeeded", id, "pi_" + id.ToString("N")[..20]);

        (await Send(payload)).AssertStatus(HttpStatusCode.OK);
        (await Send(payload)).AssertStatus(HttpStatusCode.OK);

        var saved = await f.Db(db => db.Orders.Include(o => o.Events).SingleAsync(o => o.Id == id));
        Assert.Equal("paid", saved.Status);
        Assert.NotNull(saved.PaidAt);
        Assert.StartsWith("pi_", saved.PaymentIntentId);
        Assert.Single(saved.Events, e => e.Status == "paid");
        var variant = await f.Variant(v);
        Assert.Equal(3, variant.StockOnHand);
        Assert.Equal(0, variant.StockReserved);
        Assert.Equal(1, await f.Db(db => db.StripeEvents.CountAsync(e => e.Id == "evt_ok_" + id.ToString("N"))));
    }

    [Fact]
    public async Task A_different_event_for_an_already_paid_order_does_not_pay_twice()
    {
        var v = await f.NewVariant(5);
        var (client, order) = await f.PlaceOrder(v, 1);
        var id = order["orderId"].GetGuid();
        (await client.PayFake(order.Body)).AssertStatus(HttpStatusCode.OK);
        (await Send(Payload("evt_late_" + id.ToString("N"), "payment_intent.succeeded", id))).AssertStatus(HttpStatusCode.OK);
        Assert.Equal(4, (await f.Variant(v)).StockOnHand);
    }

    [Fact]
    public async Task Payment_failed_only_records_the_event()
    {
        var v = await f.NewVariant(5);
        var (_, order) = await f.PlaceOrder(v, 1);
        var id = order["orderId"].GetGuid();
        (await Send(Payload("evt_fail_" + id.ToString("N"), "payment_intent.payment_failed", id))).AssertStatus(HttpStatusCode.OK);
        Assert.Equal("pending_payment", await f.Db(db => db.Orders.Where(o => o.Id == id).Select(o => o.Status).SingleAsync()));
        Assert.Equal(1, (await f.Variant(v)).StockReserved);
        Assert.Equal(1, await f.Db(db => db.StripeEvents.CountAsync(e => e.Id == "evt_fail_" + id.ToString("N"))));
    }

    [Fact]
    public async Task Unknown_event_types_and_unknown_orders_still_get_200()
    {
        (await Send(Payload("evt_other_1", "charge.refunded", Guid.NewGuid()))).AssertStatus(HttpStatusCode.OK);
        (await Send(Payload("evt_ghost_1", "payment_intent.succeeded", Guid.NewGuid()))).AssertStatus(HttpStatusCode.OK);
    }
}

[Collection("api")]
public sealed class SweeperTests(ApiFactory f)
{
    [Fact]
    public async Task Reservation_sweeper_expires_lapsed_orders_and_releases_stock()
    {
        var v = await f.NewVariant(3);
        var (_, order) = await f.PlaceOrder(v, 2);
        var id = order["orderId"].GetGuid();
        Assert.Equal(2, (await f.Variant(v)).StockReserved);

        await f.Services.GetRequiredService<ReservationSweeper>().SweepOnceAsync();
        Assert.Equal(2, (await f.Variant(v)).StockReserved);

        await f.Db(db => db.Database.ExecuteSqlInterpolatedAsync($"UPDATE orders SET reservation_expires_at = now() - interval '1 minute' WHERE id = {id}"));
        var count = await f.Services.GetRequiredService<ReservationSweeper>().SweepOnceAsync();
        Assert.True(count >= 1);

        var saved = await f.Db(db => db.Orders.Include(o => o.Events).SingleAsync(o => o.Id == id));
        Assert.Equal("expired", saved.Status);
        Assert.Contains(saved.Events, e => e.Status == "expired" && e.Actor == "system");
        var variant = await f.Variant(v);
        Assert.Equal(0, variant.StockReserved);
        Assert.Equal(3, variant.StockOnHand);

        Assert.Equal(0, await f.Services.GetRequiredService<ReservationSweeper>().SweepOnceAsync());
        Assert.Equal(0, (await f.Variant(v)).StockReserved);
    }

    [Fact]
    public async Task Sweeper_never_touches_paid_orders()
    {
        var v = await f.NewVariant(3);
        var (client, order) = await f.PlaceOrder(v, 1);
        await client.PayFake(order.Body);
        await f.Db(db => db.Database.ExecuteSqlInterpolatedAsync($"UPDATE orders SET reservation_expires_at = now() - interval '1 hour' WHERE id = {order["orderId"].GetGuid()}"));
        await f.Services.GetRequiredService<ReservationSweeper>().SweepOnceAsync();
        Assert.Equal("paid", await f.Db(db => db.Orders.Where(o => o.Id == order["orderId"].GetGuid()).Select(o => o.Status).SingleAsync()));
        Assert.Equal(2, (await f.Variant(v)).StockOnHand);
    }

    [Fact]
    public async Task Released_stock_can_be_bought_by_someone_else()
    {
        var v = await f.NewVariant(1);
        var (_, order) = await f.PlaceOrder(v, 1);
        var other = new Client(f);
        await f.Db(db => db.Database.ExecuteSqlInterpolatedAsync($"UPDATE orders SET reservation_expires_at = now() - interval '1 minute' WHERE id = {order["orderId"].GetGuid()}"));
        await f.Services.GetRequiredService<ReservationSweeper>().SweepOnceAsync();
        await other.AddToCart(v, 1);
        (await other.Checkout()).AssertStatus(HttpStatusCode.Created);
    }

    [Fact]
    public async Task Idempotency_sweeper_deletes_keys_older_than_24_hours_only()
    {
        var old = Guid.NewGuid().ToString();
        var fresh = Guid.NewGuid().ToString();
        await f.Db(async db =>
        {
            await db.Database.ExecuteSqlInterpolatedAsync($"INSERT INTO idempotency_keys (scope, key, request_hash, created_at) VALUES ('anon', {old}, 'a', now() - interval '25 hours')");
            await db.Database.ExecuteSqlInterpolatedAsync($"INSERT INTO idempotency_keys (scope, key, request_hash, created_at) VALUES ('anon', {fresh}, 'a', now() - interval '23 hours')");
        });
        await f.Services.GetRequiredService<Store.Api.Infrastructure.IdempotencyKeySweeper>().SweepOnceAsync();
        Assert.Equal(0, await f.Db(db => db.IdempotencyKeys.CountAsync(k => k.Key == old)));
        Assert.Equal(1, await f.Db(db => db.IdempotencyKeys.CountAsync(k => k.Key == fresh)));
    }
}
