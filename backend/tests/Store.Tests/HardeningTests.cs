using System.Net;
using Microsoft.AspNetCore.Hosting;
using Microsoft.EntityFrameworkCore;

namespace Store.Tests;

/// <summary>The limits of section 6.2 pinned at their documented values: 10 auth and 30 cart mutations per minute per IP.</summary>
public sealed class DefaultLimitsFactory : ApiFactory
{
    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        base.ConfigureWebHost(builder);
        builder.UseSetting("RateLimits:AuthPerMinute", "10");
        builder.UseSetting("RateLimits:CartPerMinute", "30");
    }
}

public sealed class DefaultRateLimitTests(DefaultLimitsFactory f) : IClassFixture<DefaultLimitsFactory>
{
    [Fact]
    public async Task Auth_allows_ten_per_minute_then_429_with_retry_after()
    {
        var client = new Client(f);
        for (var i = 0; i < 10; i++)
        {
            (await client.Post("/api/v1/auth/login", new { email = "nobody@test.local", password = "wrong-password-1" })).AssertProblem(HttpStatusCode.Unauthorized, "invalid_credentials");
        }

        var limited = await client.Post("/api/v1/auth/login", new { email = "nobody@test.local", password = "wrong-password-1" });
        limited.AssertProblem((HttpStatusCode)429, "rate_limited");
        Assert.True(limited.Raw.Headers.Contains("Retry-After"));
    }

    [Fact]
    public async Task Cart_mutations_allow_thirty_per_minute_then_429_and_reads_stay_open()
    {
        var client = new Client(f);
        for (var i = 0; i < 30; i++)
        {
            (await client.Post("/api/v1/cart/items", new { variantId = Guid.NewGuid(), quantity = 1 })).AssertProblem(HttpStatusCode.NotFound, "not_found");
        }

        (await client.Post("/api/v1/cart/items", new { variantId = Guid.NewGuid(), quantity = 1 })).AssertProblem((HttpStatusCode)429, "rate_limited");
        (await client.Get("/api/v1/cart")).AssertStatus(HttpStatusCode.OK);
    }
}

[Collection("api")]
public sealed class CartMergeRaceTests(ApiFactory f)
{
    [Fact]
    public async Task Concurrent_logins_with_one_guest_cart_merge_it_exactly_once()
    {
        var variant = await f.NewVariant(50);
        var (_, email, user) = await Kit.SignedIn(f);
        var userId = user.GetProperty("id").GetGuid();

        for (var round = 1; round <= 5; round++)
        {
            var guest = new Client(f);
            await guest.AddToCart(variant, 1);
            var token = await f.Db(db => db.Carts.Where(c => c.UserId == null && c.Status == "active" && c.Items.Any(i => i.VariantId == variant))
                .Select(c => c.Token).SingleAsync());

            var logins = await Task.WhenAll(Enumerable.Range(0, 4).Select(_ =>
                new Client(f, rawCookie: "cart_token=" + token).Post("/api/v1/auth/login", new { email, password = Kit.Password })));
            Assert.All(logins, r => r.AssertStatus(HttpStatusCode.OK));

            var quantity = await f.Db(db => db.CartItems.Where(i => i.Cart.UserId == userId && i.Cart.Status == "active" && i.VariantId == variant)
                .SumAsync(i => i.Quantity));
            Assert.Equal(round, quantity);
            Assert.Equal("merged", await f.Db(db => db.Carts.Where(c => c.Token == token).Select(c => c.Status).SingleAsync()));
        }
    }
}
