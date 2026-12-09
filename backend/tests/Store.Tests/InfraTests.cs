using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Http;
using Microsoft.Extensions.DependencyInjection;
using System.Net;

namespace Store.Tests;

[Collection("api")]
public sealed class InfraTests(ApiFactory f)
{
    [Fact]
    public async Task Health_is_ok_and_seed_created_catalog()
    {
        var reply = await new Client(f).Get("/health");
        reply.AssertStatus(HttpStatusCode.OK);
        Assert.Equal("ok", reply["status"].GetString());
        Assert.Equal("ok", reply["db"].GetString());
        var products = await new Client(f).Get("/api/v1/products?limit=48");
        Assert.True(products["total"].GetInt32() >= 14);
    }

    [Fact]
    public async Task Unknown_route_is_a_not_found_problem()
    {
        var reply = await new Client(f).Get("/api/v1/nope");
        reply.AssertProblem(HttpStatusCode.NotFound, "not_found");
        Assert.Equal("/api/v1/nope", reply["instance"].GetString());
    }

    [Fact]
    public async Task Mutating_request_without_header_is_csrf_failed()
    {
        var reply = await new Client(f, csrf: false).Post("/api/v1/auth/login", new { email = "a@b.co", password = "x" });
        reply.AssertProblem(HttpStatusCode.Forbidden, "csrf_failed");
    }

    [Fact]
    public async Task Get_without_header_is_allowed_and_webhook_is_csrf_exempt()
    {
        var anon = new Client(f, csrf: false);
        (await anon.Get("/api/v1/categories")).AssertStatus(HttpStatusCode.OK);
        var hook = await anon.Send(HttpMethod.Post, "/api/v1/webhooks/stripe", "{}");
        hook.AssertProblem(HttpStatusCode.BadRequest, "validation_failed");
    }

    [Fact]
    public async Task Malformed_json_is_validation_failed()
    {
        var reply = await new Client(f).Send(HttpMethod.Post, "/api/v1/auth/login", "{not json");
        reply.AssertProblem(HttpStatusCode.BadRequest, "validation_failed");
    }

    [Fact]
    public async Task Cors_allows_only_the_web_origin_with_credentials()
    {
        var ok = await new Client(f).Send(HttpMethod.Get, "/api/v1/categories", headers: new() { ["Origin"] = "http://localhost:8088" });
        Assert.Equal("http://localhost:8088", ok.Raw.Headers.GetValues("Access-Control-Allow-Origin").Single());
        Assert.Equal("true", ok.Raw.Headers.GetValues("Access-Control-Allow-Credentials").Single());
        var other = await new Client(f).Send(HttpMethod.Get, "/api/v1/categories", headers: new() { ["Origin"] = "http://evil.example" });
        Assert.False(other.Raw.Headers.Contains("Access-Control-Allow-Origin"));
    }

    [Fact]
    public async Task Unauthenticated_protected_route_is_a_401_problem_not_a_redirect()
    {
        var reply = await new Client(f).Get("/api/v1/orders");
        reply.AssertProblem(HttpStatusCode.Unauthorized, "unauthorized");
    }
}

public sealed class RateLimitTests(LimitedApiFactory f) : IClassFixture<LimitedApiFactory>
{
    [Fact]
    public async Task Auth_posts_are_limited_per_ip()
    {
        var client = new Client(f);
        for (var i = 0; i < 3; i++)
        {
            (await client.Post("/api/v1/auth/login", new { email = "nobody@test.local", password = "wrong-password-1" })).AssertStatus(HttpStatusCode.Unauthorized);
        }

        var limited = await client.Post("/api/v1/auth/login", new { email = "nobody@test.local", password = "wrong-password-1" });
        limited.AssertProblem(HttpStatusCode.TooManyRequests, "rate_limited");
        Assert.True(limited.Raw.Headers.Contains("Retry-After"));
    }

    [Fact]
    public async Task Cart_mutations_are_limited_but_reads_are_not()
    {
        var client = new Client(f);
        var variant = await f.NewVariant(50);
        for (var i = 0; i < 3; i++)
        {
            (await client.Post("/api/v1/cart/items", new { variantId = variant, quantity = 1 })).AssertStatus(HttpStatusCode.OK);
        }

        (await client.Post("/api/v1/cart/items", new { variantId = variant, quantity = 1 })).AssertProblem(HttpStatusCode.TooManyRequests, "rate_limited");
        for (var i = 0; i < 5; i++)
        {
            (await client.Get("/api/v1/cart")).AssertStatus(HttpStatusCode.OK);
        }
    }
}

/// <summary>Every request arrives from a public address that is not a trusted proxy.</summary>
public sealed class UntrustedPeerFactory : ApiFactory
{
    protected override void ConfigureWebHost(Microsoft.AspNetCore.Hosting.IWebHostBuilder builder)
    {
        base.ConfigureWebHost(builder);
        builder.UseSetting("RateLimits:AuthPerMinute", "3");
        builder.ConfigureServices(services => services.AddSingleton<Microsoft.AspNetCore.Hosting.IStartupFilter>(new PeerFilter()));
    }

    private sealed class PeerFilter : Microsoft.AspNetCore.Hosting.IStartupFilter
    {
        public Action<Microsoft.AspNetCore.Builder.IApplicationBuilder> Configure(Action<Microsoft.AspNetCore.Builder.IApplicationBuilder> next) => app =>
        {
            app.Use(async (HttpContext ctx, Func<Task> nxt) =>
            {
                ctx.Connection.RemoteIpAddress = System.Net.IPAddress.Parse("198.51.100.7");
                await nxt();
            });
            next(app);
        };
    }
}

public sealed class ForwardedHeaderTests(UntrustedPeerFactory f) : IClassFixture<UntrustedPeerFactory>
{
    [Fact]
    public async Task Spoofed_forwarded_for_from_an_untrusted_peer_does_not_change_the_partition()
    {
        var client = new Client(f);
        for (var i = 0; i < 3; i++)
        {
            var spoof = new Dictionary<string, string> { ["X-Forwarded-For"] = $"203.0.113.{i + 1}" };
            (await client.Send(HttpMethod.Post, "/api/v1/auth/login", new { email = "spoof@test.local", password = "wrong-password-1" }, headers: spoof)).AssertStatus(HttpStatusCode.Unauthorized);
        }

        var next = new Dictionary<string, string> { ["X-Forwarded-For"] = "203.0.113.99" };
        var limited = await client.Send(HttpMethod.Post, "/api/v1/auth/login", new { email = "spoof@test.local", password = "wrong-password-1" }, headers: next);
        limited.AssertProblem(HttpStatusCode.TooManyRequests, "rate_limited");
    }
}

/// <summary>The peer is a trusted proxy (configured network), so its X-Forwarded-For is honoured.</summary>
public sealed class TrustedPeerFactory : ApiFactory
{
    protected override void ConfigureWebHost(Microsoft.AspNetCore.Hosting.IWebHostBuilder builder)
    {
        base.ConfigureWebHost(builder);
        builder.UseSetting("RateLimits:AuthPerMinute", "3");
        builder.UseSetting("ForwardedHeaders:KnownNetworks:0", "198.51.100.7/32");
        builder.ConfigureServices(services => services.AddSingleton<Microsoft.AspNetCore.Hosting.IStartupFilter>(new PeerFilter()));
    }

    private sealed class PeerFilter : Microsoft.AspNetCore.Hosting.IStartupFilter
    {
        public Action<Microsoft.AspNetCore.Builder.IApplicationBuilder> Configure(Action<Microsoft.AspNetCore.Builder.IApplicationBuilder> next) => app =>
        {
            app.Use(async (HttpContext ctx, Func<Task> nxt) =>
            {
                ctx.Connection.RemoteIpAddress = System.Net.IPAddress.Parse("198.51.100.7");
                await nxt();
            });
            next(app);
        };
    }
}

public sealed class TrustedProxyForwardedHeaderTests(TrustedPeerFactory f) : IClassFixture<TrustedPeerFactory>
{
    [Fact]
    public async Task Forwarded_for_from_a_trusted_proxy_selects_the_partition()
    {
        var client = new Client(f);
        for (var i = 0; i < 4; i++)
        {
            var other = new Dictionary<string, string> { ["X-Forwarded-For"] = $"203.0.113.{i + 1}" };
            (await client.Send(HttpMethod.Post, "/api/v1/auth/login", new { email = "trusted@test.local", password = "wrong-password-1" }, headers: other)).AssertStatus(HttpStatusCode.Unauthorized);
        }

        var same = new Dictionary<string, string> { ["X-Forwarded-For"] = "203.0.113.50" };
        for (var i = 0; i < 3; i++)
        {
            (await client.Send(HttpMethod.Post, "/api/v1/auth/login", new { email = "trusted@test.local", password = "wrong-password-1" }, headers: same)).AssertStatus(HttpStatusCode.Unauthorized);
        }

        (await client.Send(HttpMethod.Post, "/api/v1/auth/login", new { email = "trusted@test.local", password = "wrong-password-1" }, headers: same)).AssertProblem(HttpStatusCode.TooManyRequests, "rate_limited");
    }
}
