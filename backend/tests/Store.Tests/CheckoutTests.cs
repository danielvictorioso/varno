using System.Net;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Store.Api.Infrastructure;

namespace Store.Tests;

[Collection("api")]
public sealed class CheckoutTests(ApiFactory f)
{
    public static bool JsonEqual(JsonElement a, JsonElement b) => Canon(a) == Canon(b);

    private static string Canon(JsonElement e) => e.ValueKind switch
    {
        JsonValueKind.Object => "{" + string.Join(",", e.EnumerateObject().OrderBy(p => p.Name, StringComparer.Ordinal).Select(p => $"\"{p.Name}\":{Canon(p.Value)}")) + "}",
        JsonValueKind.Array => "[" + string.Join(",", e.EnumerateArray().Select(Canon)) + "]",
        _ => e.GetRawText(),
    };

    [Fact]
    public async Task Missing_or_invalid_idempotency_key_is_validation_failed()
    {
        var v = await f.NewVariant(5);
        var client = new Client(f);
        await client.AddToCart(v);
        var missing = await client.Send(HttpMethod.Post, "/api/v1/checkout", Kit.CheckoutBody());
        missing.AssertProblem(HttpStatusCode.BadRequest, "validation_failed");
        var bad = await client.Send(HttpMethod.Post, "/api/v1/checkout", Kit.CheckoutBody(), "not-a-uuid");
        bad.AssertProblem(HttpStatusCode.BadRequest, "validation_failed");
        Assert.Equal("Idempotency-Key", bad["errors"][0].GetProperty("field").GetString());
    }

    [Fact]
    public async Task Invalid_body_lists_each_field()
    {
        var reply = await new Client(f).Checkout(new { email = "bad", shippingAddress = new { fullName = "", country = "USA" }, shippingMethod = "drone" });
        reply.AssertProblem(HttpStatusCode.BadRequest, "validation_failed");
        var fields = reply["errors"].EnumerateArray().Select(e => e.GetProperty("field").GetString()).ToList();
        Assert.Contains("email", fields);
        Assert.Contains("shippingMethod", fields);
        Assert.Contains("shippingAddress.fullName", fields);
        Assert.Contains("shippingAddress.country", fields);
        Assert.Contains("shippingAddress.line1", fields);
    }

    [Fact]
    public async Task Empty_cart_is_cart_empty()
    {
        (await new Client(f).Checkout()).AssertProblem((HttpStatusCode)422, "cart_empty");
    }

    [Fact]
    public async Task Happy_path_reserves_stock_and_returns_the_contract_body()
    {
        var v = await f.NewVariant(5, priceCents: 10000);
        var (_, order) = await f.PlaceOrder(v, 2);

        Assert.StartsWith("VR-", order["number"].GetString());
        Assert.Equal(43, order["accessToken"].GetString()!.Length);
        Assert.Equal(21200, order["totalCents"].GetInt32());
        Assert.Equal("fake", order["provider"].GetString());
        Assert.Equal(JsonValueKind.Null, order["clientSecret"].ValueKind);
        Assert.Equal(JsonValueKind.Null, order["publishableKey"].ValueKind);
        var expires = order["reservationExpiresAt"].GetDateTimeOffset();
        Assert.InRange((expires - DateTimeOffset.UtcNow).TotalMinutes, 14, 15.1);

        var variant = await f.Variant(v);
        Assert.Equal(2, variant.StockReserved);
        Assert.Equal(5, variant.StockOnHand);
        var saved = await f.Db(db => db.Orders.Include(o => o.Items).Include(o => o.Events).SingleAsync(o => o.Id == order["orderId"].GetGuid()));
        Assert.Equal("pending_payment", saved.Status);
        Assert.Equal(20000, saved.SubtotalCents);
        Assert.Equal(1200, saved.ShippingCents);
        Assert.Equal(0, saved.TaxCents);
        Assert.Equal("fake", saved.PaymentProvider);
        Assert.Single(saved.Items);
        Assert.Equal("system", saved.Events.Single().Actor);
    }

    [Theory]
    [InlineData(1, "standard", 1200)]
    [InlineData(1, "express", 2800)]
    [InlineData(3, "standard", 0)]
    [InlineData(3, "express", 2800)]
    public async Task Shipping_rules(int quantity, string method, int shipping)
    {
        var v = await f.NewVariant(10, priceCents: 10000);
        var client = new Client(f);
        await client.AddToCart(v, quantity);
        var order = await client.Checkout(Kit.CheckoutBody(method));
        order.AssertStatus(HttpStatusCode.Created);
        Assert.Equal(quantity * 10000 + shipping, order["totalCents"].GetInt32());
    }

    [Fact]
    public async Task Same_key_same_body_replays_the_identical_response_without_a_second_order()
    {
        var v = await f.NewVariant(5);
        var client = new Client(f);
        await client.AddToCart(v, 1);
        var key = Guid.NewGuid().ToString();
        var first = await client.Checkout(key: key);
        var second = await client.Checkout(key: key);
        first.AssertStatus(HttpStatusCode.Created);
        second.AssertStatus(HttpStatusCode.Created);
        Assert.True(JsonEqual(first.Body, second.Body));
        Assert.Equal("true", second.Raw.Headers.GetValues("Idempotent-Replayed").Single());
        Assert.Equal(1, await f.Db(db => db.Orders.CountAsync(o => o.Items.Any(i => i.VariantId == v))));
        Assert.Equal(1, (await f.Variant(v)).StockReserved);
    }

    [Fact]
    public async Task Same_key_different_body_is_idempotency_conflict()
    {
        var v = await f.NewVariant(5);
        var client = new Client(f);
        await client.AddToCart(v, 1);
        var key = Guid.NewGuid().ToString();
        (await client.Checkout(key: key)).AssertStatus(HttpStatusCode.Created);
        (await client.Checkout(Kit.CheckoutBody("express"), key)).AssertProblem(HttpStatusCode.Conflict, "idempotency_conflict");
    }

    [Fact]
    public async Task Key_still_running_is_idempotency_in_flight()
    {
        var v = await f.NewVariant(5);
        var client = new Client(f);
        var cartId = (await client.AddToCart(v, 1))["id"].GetGuid();
        var token = await f.Db(db => db.Carts.Where(c => c.Id == cartId).Select(c => c.Token).SingleAsync());
        var body = Kit.CheckoutBody();
        var request = new Store.Api.Features.Checkout.CheckoutRequest(
            "buyer@test.local",
            new("Ada Buyer", "1 Main St", null, "Austin", "TX", "78701", "US", null),
            "standard");
        var hash = Convert.ToHexStringLower(SHA256.HashData(Encoding.UTF8.GetBytes("POST /api/v1/checkout\n" + JsonSerializer.Serialize(request, ProblemFactory.Json))));
        var key = Guid.NewGuid().ToString();
        await f.Db(db => db.Database.ExecuteSqlInterpolatedAsync(
            $"INSERT INTO idempotency_keys (scope, key, request_hash) VALUES ({"c:" + token}, {key}, {hash})"));

        (await client.Checkout(body, key)).AssertProblem(HttpStatusCode.Conflict, "idempotency_in_flight");
    }

    [Fact]
    public async Task New_key_for_a_cart_with_a_pending_order_returns_that_order()
    {
        var v = await f.NewVariant(5);
        var (client, first) = await f.PlaceOrder(v, 1);
        var second = await client.Checkout();
        second.AssertStatus(HttpStatusCode.Created);
        Assert.Equal(first["orderId"].GetGuid(), second["orderId"].GetGuid());
        Assert.Equal(first["accessToken"].GetString(), second["accessToken"].GetString());
        Assert.Equal(first["reservationExpiresAt"].GetDateTimeOffset(), second["reservationExpiresAt"].GetDateTimeOffset());
        Assert.Equal(1, (await f.Variant(v)).StockReserved);
    }

    [Fact]
    public async Task Changed_price_reprices_the_cart_and_returns_price_changed_then_succeeds()
    {
        var v = await f.NewVariant(5, priceCents: 10000);
        var client = new Client(f);
        await client.AddToCart(v, 1);
        await f.Db(db => db.ProductVariants.Where(x => x.Id == v).ExecuteUpdateAsync(s => s.SetProperty(x => x.PriceCents, 12000)));

        var changed = await client.Checkout();
        changed.AssertProblem(HttpStatusCode.Conflict, "price_changed");
        Assert.Equal(0, (await f.Variant(v)).StockReserved);
        var cart = await client.Get("/api/v1/cart");
        Assert.Equal(12000, cart["lines"][0].GetProperty("unitPriceCents").GetInt32());

        var retry = await client.Checkout();
        retry.AssertStatus(HttpStatusCode.Created);
        Assert.Equal(13200, retry["totalCents"].GetInt32());
    }

    [Fact]
    public async Task Not_enough_stock_at_checkout_is_out_of_stock_and_reserves_nothing()
    {
        var plenty = await f.NewVariant(10);
        var scarce = await f.NewVariant(1);
        var client = new Client(f);
        await client.AddToCart(plenty, 2);
        await client.AddToCart(scarce, 1);
        await f.Db(db => db.ProductVariants.Where(x => x.Id == scarce).ExecuteUpdateAsync(s => s.SetProperty(x => x.StockOnHand, 0)));

        var reply = await client.Checkout();
        reply.AssertProblem(HttpStatusCode.Conflict, "out_of_stock");
        Assert.Equal(scarce.ToString(), reply["errors"][0].GetProperty("field").GetString());
        Assert.Equal(0, reply["errors"][0].GetProperty("available").GetInt32());
        Assert.Equal(0, (await f.Variant(plenty)).StockReserved);
    }

    [Fact]
    public async Task Two_carts_racing_for_the_last_unit_produce_exactly_one_order()
    {
        var v = await f.NewVariant(1);
        var a = new Client(f);
        var b = new Client(f);
        await a.AddToCart(v);
        await b.AddToCart(v);

        var results = await Task.WhenAll(a.Checkout(), b.Checkout());
        var statuses = results.Select(r => r.Status).OrderBy(s => (int)s).ToArray();
        Assert.Equal([HttpStatusCode.Created, HttpStatusCode.Conflict], statuses);
        results.Single(r => r.Status == HttpStatusCode.Conflict).AssertProblem(HttpStatusCode.Conflict, "out_of_stock");
        var variant = await f.Variant(v);
        Assert.Equal(1, variant.StockReserved);
        Assert.Equal(1, variant.StockOnHand);
    }

    [Fact]
    public async Task Concurrent_requests_with_the_same_key_create_one_order()
    {
        var v = await f.NewVariant(5);
        var client = new Client(f);
        await client.AddToCart(v);
        var key = Guid.NewGuid().ToString();
        var results = await Task.WhenAll(Enumerable.Range(0, 4).Select(_ => client.Checkout(key: key)));
        Assert.All(results, r => Assert.True(r.Status is HttpStatusCode.Created or HttpStatusCode.Conflict, r.Body.ToString()));
        Assert.Contains(results, r => r.Status == HttpStatusCode.Created);
        Assert.All(results.Where(r => r.Status == HttpStatusCode.Conflict), r => Assert.Equal("idempotency_in_flight", r.Code));
        Assert.Equal(1, await f.Db(db => db.Orders.CountAsync(o => o.Items.Any(i => i.VariantId == v))));
    }

    [Fact]
    public async Task Signed_in_checkout_attaches_the_order_to_the_user()
    {
        var v = await f.NewVariant(5);
        var (client, _, user) = await Kit.SignedIn(f);
        var (_, order) = await f.PlaceOrder(v, 1, client);
        var userId = await f.Db(db => db.Orders.Where(o => o.Id == order["orderId"].GetGuid()).Select(o => o.UserId).SingleAsync());
        Assert.Equal(user.GetProperty("id").GetGuid(), userId);
    }

    [Fact]
    public async Task Expired_reservation_does_not_block_a_new_checkout_for_the_same_cart()
    {
        var v = await f.NewVariant(5);
        var (client, first) = await f.PlaceOrder(v, 1);
        await f.Db(db => db.Database.ExecuteSqlInterpolatedAsync(
            $"UPDATE orders SET reservation_expires_at = now() - interval '1 minute' WHERE id = {first["orderId"].GetGuid()}"));
        // The sweeper has not run yet, so release explicitly like it would, then check out again.
        await f.Services.GetRequiredService<Store.Api.Features.Payments.ReservationSweeper>().SweepOnceAsync();
        var second = await client.Checkout();
        second.AssertStatus(HttpStatusCode.Created);
        Assert.NotEqual(first["orderId"].GetGuid(), second["orderId"].GetGuid());
        Assert.Equal(1, (await f.Variant(v)).StockReserved);
    }
}

[Collection("api")]
public sealed class PaymentConfigTests(ApiFactory f)
{
    [Fact]
    public async Task Config_reports_the_fake_provider()
    {
        var reply = await new Client(f).Get("/api/v1/payments/config");
        reply.AssertStatus(HttpStatusCode.OK);
        Assert.Equal("fake", reply["provider"].GetString());
        Assert.Equal(JsonValueKind.Null, reply["publishableKey"].ValueKind);
    }
}

public sealed class StripeUnavailableTests(StripeApiFactory f) : IClassFixture<StripeApiFactory>
{
    [Fact]
    public async Task Stripe_without_a_secret_key_is_payments_unavailable_and_releases_the_reservation()
    {
        var v = await f.NewVariant(3);
        var client = new Client(f);
        await client.AddToCart(v, 1);
        (await client.Checkout()).AssertProblem((HttpStatusCode)503, "payments_unavailable");
        Assert.Equal(0, (await f.Variant(v)).StockReserved);
        var order = await f.Db(db => db.Orders.Include(o => o.Events).SingleAsync(o => o.Items.Any(i => i.VariantId == v)));
        Assert.Equal("expired", order.Status);
        Assert.Contains(order.Events, e => e.Status == "expired");
    }

    [Fact]
    public async Task A_failed_attempt_can_be_retried_with_the_same_key()
    {
        var v = await f.NewVariant(3);
        var client = new Client(f);
        await client.AddToCart(v, 1);
        var key = Guid.NewGuid().ToString();
        (await client.Checkout(key: key)).AssertProblem((HttpStatusCode)503, "payments_unavailable");
        Assert.Equal(0, await f.Db(db => db.IdempotencyKeys.CountAsync(k => k.Key == key)));
        (await client.Checkout(key: key)).AssertProblem((HttpStatusCode)503, "payments_unavailable");
    }

    [Fact]
    public async Task Config_reports_stripe_and_fake_payments_are_not_found()
    {
        Assert.Equal("stripe", (await new Client(f).Get("/api/v1/payments/config"))["provider"].GetString());
        var reply = await new Client(f).Post($"/api/v1/payments/fake/{Guid.NewGuid()}", new { accessToken = "x", cardNumber = "4242424242424242" });
        reply.AssertProblem(HttpStatusCode.NotFound, "not_found");
    }
}
