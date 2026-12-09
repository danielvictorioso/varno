using System.Net;
using Microsoft.EntityFrameworkCore;

namespace Store.Tests;

[Collection("api")]
public sealed class CartTests(ApiFactory f)
{
    [Fact]
    public async Task Get_creates_an_empty_guest_cart_and_sets_the_cookie()
    {
        var client = new Client(f);
        var reply = await client.Get("/api/v1/cart");
        reply.AssertStatus(HttpStatusCode.OK);
        Assert.Equal(0, reply["itemCount"].GetInt32());
        Assert.Equal(25000, reply["freeShippingThresholdCents"].GetInt32());
        var cookie = reply.Raw.Headers.GetValues("Set-Cookie").Single(c => c.StartsWith("cart_token=", StringComparison.Ordinal));
        Assert.Contains("httponly", cookie, StringComparison.OrdinalIgnoreCase);
        Assert.Contains("samesite=lax", cookie, StringComparison.OrdinalIgnoreCase);
        var again = await client.Get("/api/v1/cart");
        Assert.Equal(reply["id"].GetGuid(), again["id"].GetGuid());
    }

    [Fact]
    public async Task Add_increments_and_totals_follow_the_unit_price()
    {
        var v = await f.NewVariant(20, priceCents: 1500);
        var client = new Client(f);
        await client.AddToCart(v, 2);
        var cart = await client.AddToCart(v, 3);
        var line = cart["lines"].EnumerateArray().Single();
        Assert.Equal(5, line.GetProperty("quantity").GetInt32());
        Assert.Equal(1500, line.GetProperty("unitPriceCents").GetInt32());
        Assert.Equal(1500, line.GetProperty("currentPriceCents").GetInt32());
        Assert.Equal(7500, line.GetProperty("lineTotalCents").GetInt32());
        Assert.Equal(20, line.GetProperty("available").GetInt32());
        Assert.Equal(7500, cart["subtotalCents"].GetInt32());
        Assert.Equal(5, cart["itemCount"].GetInt32());
        Assert.Equal(v, line.GetProperty("variantId").GetGuid());
    }

    [Theory]
    [InlineData(0)]
    [InlineData(11)]
    [InlineData(-1)]
    public async Task Quantity_outside_1_to_10_is_cart_limit(int quantity)
    {
        var v = await f.NewVariant(50);
        (await new Client(f).Post("/api/v1/cart/items", new { variantId = v, quantity })).AssertProblem((HttpStatusCode)422, "cart_limit");
    }

    [Fact]
    public async Task More_than_ten_of_one_line_after_increments_is_cart_limit()
    {
        var v = await f.NewVariant(50);
        var client = new Client(f);
        await client.AddToCart(v, 8);
        (await client.Post("/api/v1/cart/items", new { variantId = v, quantity = 3 })).AssertProblem((HttpStatusCode)422, "cart_limit");
    }

    [Fact]
    public async Task Twenty_first_line_is_cart_limit()
    {
        var client = new Client(f);
        for (var i = 0; i < 20; i++)
        {
            await client.AddToCart(await f.NewVariant(5));
        }

        (await client.Post("/api/v1/cart/items", new { variantId = await f.NewVariant(5), quantity = 1 })).AssertProblem((HttpStatusCode)422, "cart_limit");
    }

    [Fact]
    public async Task Quantity_above_available_is_out_of_stock_with_available_per_variant()
    {
        var v = await f.NewVariant(2);
        var reply = await new Client(f).Post("/api/v1/cart/items", new { variantId = v, quantity = 3 });
        reply.AssertProblem(HttpStatusCode.Conflict, "out_of_stock");
        var error = reply["errors"][0];
        Assert.Equal(v.ToString(), error.GetProperty("field").GetString());
        Assert.Equal(2, error.GetProperty("available").GetInt32());
    }

    [Fact]
    public async Task Reserved_stock_is_not_available()
    {
        var v = await f.NewVariant(3);
        await f.PlaceOrder(v, 2);
        var other = new Client(f);
        var reply = await other.Post("/api/v1/cart/items", new { variantId = v, quantity = 2 });
        reply.AssertProblem(HttpStatusCode.Conflict, "out_of_stock");
        Assert.Equal(1, reply["errors"][0].GetProperty("available").GetInt32());
        await other.AddToCart(v, 1);
    }

    [Fact]
    public async Task Inactive_variant_draft_product_and_unknown_variant_are_not_found()
    {
        var client = new Client(f);
        var inactive = await f.NewVariant(5, active: false);
        var draft = await f.NewVariant(5, productStatus: "draft");
        foreach (var id in new[] { inactive, draft, Guid.NewGuid() })
        {
            (await client.Post("/api/v1/cart/items", new { variantId = id, quantity = 1 })).AssertProblem(HttpStatusCode.NotFound, "not_found");
        }
    }

    [Fact]
    public async Task Missing_fields_are_validation_failed()
    {
        (await new Client(f).Post("/api/v1/cart/items", new { quantity = 1 })).AssertProblem(HttpStatusCode.BadRequest, "validation_failed");
        (await new Client(f).Post("/api/v1/cart/items", new { variantId = Guid.NewGuid() })).AssertProblem(HttpStatusCode.BadRequest, "validation_failed");
    }

    [Fact]
    public async Task Patch_updates_checks_limits_and_stock()
    {
        var v = await f.NewVariant(4);
        var client = new Client(f);
        var lineId = (await client.AddToCart(v, 1))["lines"][0].GetProperty("id").GetGuid();

        var updated = await client.Patch($"/api/v1/cart/items/{lineId}", new { quantity = 4 });
        updated.AssertStatus(HttpStatusCode.OK);
        Assert.Equal(4, updated["lines"][0].GetProperty("quantity").GetInt32());
        (await client.Patch($"/api/v1/cart/items/{lineId}", new { quantity = 5 })).AssertProblem(HttpStatusCode.Conflict, "out_of_stock");
        (await client.Patch($"/api/v1/cart/items/{lineId}", new { quantity = 11 })).AssertProblem((HttpStatusCode)422, "cart_limit");
        (await client.Patch($"/api/v1/cart/items/{Guid.NewGuid()}", new { quantity = 1 })).AssertProblem(HttpStatusCode.NotFound, "not_found");
    }

    [Fact]
    public async Task Another_visitor_cannot_touch_my_line()
    {
        var v = await f.NewVariant(4);
        var mine = new Client(f);
        var lineId = (await mine.AddToCart(v, 1))["lines"][0].GetProperty("id").GetGuid();
        var theirs = new Client(f);
        (await theirs.Patch($"/api/v1/cart/items/{lineId}", new { quantity = 2 })).AssertProblem(HttpStatusCode.NotFound, "not_found");
        await theirs.Delete($"/api/v1/cart/items/{lineId}");
        Assert.Equal(1, (await mine.Get("/api/v1/cart"))["itemCount"].GetInt32());
    }

    [Fact]
    public async Task Delete_removes_the_line()
    {
        var v = await f.NewVariant(4);
        var client = new Client(f);
        var lineId = (await client.AddToCart(v, 2))["lines"][0].GetProperty("id").GetGuid();
        var reply = await client.Delete($"/api/v1/cart/items/{lineId}");
        reply.AssertStatus(HttpStatusCode.OK);
        Assert.Equal(0, reply["itemCount"].GetInt32());
    }

    [Fact]
    public async Task Tampered_cart_cookie_gets_a_new_cart()
    {
        var client = new Client(f);
        var reply = await client.Send(HttpMethod.Get, "/api/v1/cart", headers: new() { ["Cookie"] = "cart_token=forged" });
        reply.AssertStatus(HttpStatusCode.OK);
        Assert.Equal(0, reply["itemCount"].GetInt32());
        Assert.Equal(0, await f.Db(db => db.Carts.CountAsync(c => c.Token == "forged")));
    }

    [Fact]
    public async Task Signed_in_cart_persists_across_clients()
    {
        var v = await f.NewVariant(9);
        var (first, email, _) = await Kit.SignedIn(f);
        await first.AddToCart(v, 2);
        var second = new Client(f);
        await second.Post("/api/v1/auth/login", new { email, password = Kit.Password });
        Assert.Equal(2, (await second.Get("/api/v1/cart"))["itemCount"].GetInt32());
    }
}
