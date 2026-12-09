using System.Net;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Store.Api.Domain;

namespace Store.Tests;

/// <summary>Helpers shared by the Sprint 2 tests (search, reviews, admin).</summary>
public static class Sprint2Kit
{
    public const string AdminEmail = "admin@test.local";
    public const string AdminPassword = "test-admin-password";

    public static async Task<Client> Admin(this ApiFactory f)
    {
        var client = new Client(f);
        (await client.Post("/api/v1/auth/login", new { email = AdminEmail, password = AdminPassword })).AssertStatus(HttpStatusCode.OK);
        return client;
    }

    public static Task<string> SlugOf(this ApiFactory f, Guid variantId) =>
        f.Db(db => db.ProductVariants.Where(v => v.Id == variantId).Select(v => v.Product.Slug).SingleAsync());

    public static Task<Guid> ProductIdOf(this ApiFactory f, Guid variantId) =>
        f.Db(db => db.ProductVariants.Where(v => v.Id == variantId).Select(v => v.ProductId).SingleAsync());

    public static Task<Guid> CategoryId(this ApiFactory f) => f.Db(db => db.Categories.OrderBy(c => c.SortOrder).Select(c => c.Id).FirstAsync());

    /// <summary>A signed-in customer who placed and paid an order for the variant.</summary>
    public static async Task<(Client Client, Guid OrderId, string Number, string Email)> Buyer(
        this ApiFactory f, Guid variantId, int quantity = 1, string? checkoutEmail = null)
    {
        var (client, email, _) = await Kit.SignedIn(f);
        var (_, order) = await f.PlaceOrderAs(client, variantId, quantity, checkoutEmail);
        (await client.PayFake(order.Body)).AssertStatus(HttpStatusCode.OK);
        return (client, order["orderId"].GetGuid(), order["number"].GetString()!, email);
    }

    public static async Task<(Client Client, Reply Order)> PlaceOrderAs(this ApiFactory f, Client client, Guid variantId, int quantity, string? email)
    {
        await client.AddToCart(variantId, quantity);
        var order = await client.Checkout(Kit.CheckoutBody(email: email ?? "buyer@test.local"));
        order.AssertStatus(HttpStatusCode.Created);
        return (client, order);
    }

    public static Task SetOrderStatus(this ApiFactory f, Guid orderId, string status) =>
        f.Db(db => db.Orders.Where(o => o.Id == orderId).ExecuteUpdateAsync(s => s.SetProperty(o => o.Status, status)));

    public static List<JsonElement> Items(this Reply r) => [.. r["items"].EnumerateArray()];

    public static string? Next(this Reply r) => r["nextCursor"].ValueKind == JsonValueKind.Null ? null : r["nextCursor"].GetString();

    public static List<string> Ids(this Reply r) => [.. r.Items().Select(i => i.GetProperty("id").GetString()!)];

    /// <summary>Follows nextCursor until the end; returns every item's id in order.</summary>
    public static async Task<List<string>> WalkIds(this Client c, string url, int limit)
    {
        var ids = new List<string>();
        string? cursor = null;
        for (var page = 0; page < 100; page++)
        {
            var sep = url.Contains('?') ? "&" : "?";
            var reply = await c.Get($"{url}{sep}limit={limit}" + (cursor is null ? string.Empty : "&cursor=" + Uri.EscapeDataString(cursor)));
            reply.AssertStatus(HttpStatusCode.OK);
            ids.AddRange(reply.Ids());
            cursor = reply.Next();
            if (cursor is null)
            {
                return ids;
            }
        }

        throw new InvalidOperationException("paging did not terminate");
    }

    public static object ProductBody(Guid categoryId, string slug, string[]? skus = null, string kind = "watch", string status = "active") => new
    {
        slug,
        name = "Admin Test " + slug,
        tagline = "A tagline",
        description = "A description long enough to read.",
        categoryId,
        kind,
        specs = new { caseSizeMm = 40, material = "Steel" },
        model = new { type = kind },
        status,
        featuredRank = (int?)null,
        images = new[] { new { url = "/renders/test.png", alt = "alt", variantSku = (string?)null } },
        variants = (skus ?? [slug + "-a"]).Select((sku, i) => new
        {
            sku, name = "Variant " + sku, options = new { finish = "steel" }, priceCents = 10000 + i, compareAtCents = (int?)null,
            stockOnHand = 5, position = i, isActive = true,
        }).ToArray(),
    };

    public static string NewSlug() => "adm-" + Guid.NewGuid().ToString("N")[..12];

    public static Dictionary<string, string> IfMatch(string etag) => new() { ["If-Match"] = etag };

    public static string ETag(this Reply r) => r.Raw.Headers.ETag?.Tag ?? throw new InvalidOperationException("no ETag");
}
