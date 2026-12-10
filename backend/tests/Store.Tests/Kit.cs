using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Store.Api.Data;
using Store.Api.Domain;

namespace Store.Tests;

public sealed record Reply(HttpStatusCode Status, JsonElement Body, HttpResponseMessage Raw)
{
    public string Code => Body.GetProperty("code").GetString()!;

    public JsonElement this[string name] => Body.GetProperty(name);

    public void AssertStatus(HttpStatusCode expected) => Assert.True(expected == Status, $"expected {expected} got {Status}: {Body}");

    public Reply AssertProblem(HttpStatusCode status, string code)
    {
        AssertStatus(status);
        Assert.Equal(code, Code);
        Assert.Equal($"https://store.local/problems/{code}", this["type"].GetString());
        Assert.False(string.IsNullOrEmpty(this["traceId"].GetString()));
        Assert.Equal(JsonValueKind.Array, this["errors"].ValueKind);
        Assert.Contains("problem+json", Raw.Content.Headers.ContentType?.MediaType);
        return this;
    }
}

/// <summary>An HTTP client with its own cookie jar and the CSRF header set.</summary>
public sealed class Client
{
    private readonly HttpClient _http;

    public Client(WebApplicationFactory<Program> factory, bool csrf = true, string? rawCookie = null)
    {
        _http = factory.CreateClient(new WebApplicationFactoryClientOptions { HandleCookies = rawCookie is null, AllowAutoRedirect = false });
        if (rawCookie is not null)
        {
            _http.DefaultRequestHeaders.Add("Cookie", rawCookie);
        }

        if (csrf)
        {
            _http.DefaultRequestHeaders.Add("X-Requested-With", "store");
        }
    }

    public async Task<Reply> Send(HttpMethod method, string url, object? body = null, string? idempotencyKey = null, Dictionary<string, string>? headers = null)
    {
        using var request = new HttpRequestMessage(method, url);
        if (body is string raw)
        {
            request.Content = new StringContent(raw, System.Text.Encoding.UTF8, "application/json");
        }
        else if (body is not null)
        {
            request.Content = JsonContent.Create(body);
        }

        if (idempotencyKey is not null)
        {
            request.Headers.Add("Idempotency-Key", idempotencyKey);
        }

        foreach (var (k, v) in headers ?? [])
        {
            request.Headers.TryAddWithoutValidation(k, v);
        }

        var response = await _http.SendAsync(request);
        var text = await response.Content.ReadAsStringAsync();
        var json = string.IsNullOrWhiteSpace(text) ? default : JsonDocument.Parse(text).RootElement.Clone();
        return new Reply(response.StatusCode, json, response);
    }

    public async Task<Reply> PostFile(string url, string fileName, byte[] content, string contentType = "application/octet-stream")
    {
        using var form = new MultipartFormDataContent();
        var part = new ByteArrayContent(content);
        part.Headers.ContentType = new System.Net.Http.Headers.MediaTypeHeaderValue(contentType);
        form.Add(part, "file", fileName);
        var response = await _http.PostAsync(url, form);
        var text = await response.Content.ReadAsStringAsync();
        var json = string.IsNullOrWhiteSpace(text) ? default : JsonDocument.Parse(text).RootElement.Clone();
        return new Reply(response.StatusCode, json, response);
    }

    public Task<Reply> Get(string url) => Send(HttpMethod.Get, url);

    public Task<Reply> Put(string url, object body, Dictionary<string, string>? headers = null) => Send(HttpMethod.Put, url, body, null, headers);

    public Task<Reply> Post(string url, object? body = null, string? key = null) => Send(HttpMethod.Post, url, body ?? new { }, key);

    public Task<Reply> Patch(string url, object body) => Send(HttpMethod.Patch, url, body);

    public Task<Reply> Delete(string url) => Send(HttpMethod.Delete, url);
}

public static class Kit
{
    public static string Email() => $"user-{Guid.NewGuid():N}@test.local";

    public const string Password = "Correct-horse-9";

    public static async Task<(Client Client, string Email, JsonElement User)> SignedIn(ApiFactory f)
    {
        var client = new Client(f);
        var email = Email();
        var reply = await client.Post("/api/v1/auth/register", new { email, password = Password, displayName = "Test User" });
        reply.AssertStatus(HttpStatusCode.Created);
        return (client, email, reply.Body);
    }

    public static async Task<T> Db<T>(this ApiFactory f, Func<StoreDbContext, Task<T>> work)
    {
        await using var scope = f.Services.CreateAsyncScope();
        return await work(scope.ServiceProvider.GetRequiredService<StoreDbContext>());
    }

    public static Task Db(this ApiFactory f, Func<StoreDbContext, Task> work) => f.Db<int>(async db =>
    {
        await work(db);
        return 0;
    });

    /// <summary>An isolated active product with one active variant.</summary>
    public static Task<Guid> NewVariant(this ApiFactory f, int stock, int priceCents = 10000, bool active = true, string productStatus = ProductStatus.Active) =>
        f.Db(async db =>
        {
            var category = await db.Categories.OrderBy(c => c.SortOrder).FirstAsync();
            var id = Guid.NewGuid().ToString("N")[..10];
            var product = new Product
            {
                Slug = "test-" + id, Name = "Test " + id, Tagline = "t", Description = "d", CategoryId = category.Id,
                Kind = "watch", Status = productStatus, FeaturedRank = 500,
            };
            var variant = new ProductVariant { Sku = "T-" + id, Name = "Default", PriceCents = priceCents, StockOnHand = stock, IsActive = active };
            product.Variants.Add(variant);
            db.Products.Add(product);
            await db.SaveChangesAsync();
            return variant.Id;
        });

    public static Task<ProductVariant> Variant(this ApiFactory f, Guid id) =>
        f.Db(db => db.ProductVariants.AsNoTracking().FirstAsync(v => v.Id == id));

    public static async Task<Reply> AddToCart(this Client c, Guid variantId, int quantity = 1)
    {
        var reply = await c.Post("/api/v1/cart/items", new { variantId, quantity });
        reply.AssertStatus(HttpStatusCode.OK);
        return reply;
    }

    public static object CheckoutBody(string method = "standard", string email = "buyer@test.local") => new
    {
        email,
        shippingAddress = new { fullName = "Ada Buyer", line1 = "1 Main St", city = "Austin", region = "TX", postalCode = "78701", country = "US" },
        shippingMethod = method,
    };

    public static Task<Reply> Checkout(this Client c, object? body = null, string? key = null) =>
        c.Send(HttpMethod.Post, "/api/v1/checkout", body ?? CheckoutBody(), key ?? Guid.NewGuid().ToString());

    /// <summary>Guest (or signed-in) client with the variant in its cart and a placed order.</summary>
    public static async Task<(Client Client, Reply Order)> PlaceOrder(this ApiFactory f, Guid variantId, int quantity = 1, Client? client = null)
    {
        client ??= new Client(f);
        await client.AddToCart(variantId, quantity);
        var order = await client.Checkout();
        order.AssertStatus(HttpStatusCode.Created);
        return (client, order);
    }

    public static Task<Reply> PayFake(this Client c, JsonElement order, string card = "4242424242424242") =>
        c.Post($"/api/v1/payments/fake/{order.GetProperty("orderId").GetString()}", new { accessToken = order.GetProperty("accessToken").GetString(), cardNumber = card });
}
