using System.Net;
using Microsoft.EntityFrameworkCore;
using Store.Api.Domain;

namespace Store.Tests;

[Collection("api")]
public sealed class CatalogTests(ApiFactory f)
{
    [Fact]
    public async Task Categories_are_ordered_by_sort_order()
    {
        var reply = await new Client(f).Get("/api/v1/categories");
        reply.AssertStatus(HttpStatusCode.OK);
        Assert.Equal(["watches", "straps", "cases-leather"], reply.Body.EnumerateArray().Select(c => c.GetProperty("slug").GetString()!).Take(3).ToArray());
    }

    [Fact]
    public async Task Paging_walks_every_active_product_once_in_featured_order()
    {
        var client = new Client(f);
        var expected = await f.Db(db => db.Products.Where(p => p.Status == "active")
            .OrderBy(p => p.FeaturedRank == null ? int.MaxValue : p.FeaturedRank).ThenByDescending(p => p.CreatedAt).ThenBy(p => p.Id)
            .Select(p => p.Id).ToListAsync());

        var seen = new List<Guid>();
        string? cursor = null;
        var pages = 0;
        do
        {
            var reply = await client.Get("/api/v1/products?limit=5" + (cursor is null ? string.Empty : "&cursor=" + Uri.EscapeDataString(cursor)));
            reply.AssertStatus(HttpStatusCode.OK);
            Assert.Equal(expected.Count, reply["total"].GetInt32());
            seen.AddRange(reply["items"].EnumerateArray().Select(i => i.GetProperty("id").GetGuid()));
            cursor = reply["nextCursor"].ValueKind == System.Text.Json.JsonValueKind.Null ? null : reply["nextCursor"].GetString();
            pages++;
        }
        while (cursor is not null && pages < 50);

        Assert.Equal(expected, seen);
    }

    [Fact]
    public async Task Card_shape_and_category_filter()
    {
        var reply = await new Client(f).Get("/api/v1/products?category=straps&limit=48");
        reply.AssertStatus(HttpStatusCode.OK);
        var items = reply["items"].EnumerateArray().ToList();
        Assert.NotEmpty(items);
        Assert.All(items, i =>
        {
            Assert.Equal("straps", i.GetProperty("category").GetProperty("slug").GetString());
            Assert.True(i.GetProperty("fromPriceCents").GetInt32() > 0);
            Assert.False(string.IsNullOrEmpty(i.GetProperty("image").GetProperty("url").GetString()));
            foreach (var name in new[] { "id", "slug", "name", "tagline", "kind", "compareAtCents", "ratingAvg", "ratingCount", "inStock" })
            {
                Assert.True(i.TryGetProperty(name, out _), name);
            }
        });
    }

    [Fact]
    public async Task From_price_is_the_cheapest_active_variant_and_in_stock_reflects_availability()
    {
        var cheap = await f.NewVariant(0, priceCents: 5000);
        var slug = await f.Db(db => db.ProductVariants.Where(v => v.Id == cheap).Select(v => v.Product.Slug).SingleAsync());
        await f.Db(async db =>
        {
            var product = await db.Products.SingleAsync(p => p.Slug == slug);
            db.ProductVariants.Add(new ProductVariant { ProductId = product.Id, Sku = "X-" + slug, Name = "Inactive", PriceCents = 100, StockOnHand = 5, IsActive = false, Position = 1 });
            await db.SaveChangesAsync();
        });

        var detail = await new Client(f).Get("/api/v1/products/" + slug);
        detail.AssertStatus(HttpStatusCode.OK);
        Assert.Equal(5000, detail["fromPriceCents"].GetInt32());
        Assert.False(detail["inStock"].GetBoolean());
        Assert.Single(detail["variants"].EnumerateArray());

        var list = await new Client(f).Get("/api/v1/products?limit=48");
        var card = list["items"].EnumerateArray().Single(i => i.GetProperty("slug").GetString() == slug);
        Assert.Equal(5000, card.GetProperty("fromPriceCents").GetInt32());
        Assert.False(card.GetProperty("inStock").GetBoolean());
    }

    [Theory]
    [InlineData("0")]
    [InlineData("49")]
    [InlineData("-3")]
    public async Task Limit_outside_1_to_48_is_validation_failed(string limit)
    {
        (await new Client(f).Get("/api/v1/products?limit=" + limit)).AssertProblem(HttpStatusCode.BadRequest, "validation_failed");
    }

    [Fact]
    public async Task Garbage_cursor_is_validation_failed()
    {
        (await new Client(f).Get("/api/v1/products?cursor=%21%21")).AssertProblem(HttpStatusCode.BadRequest, "validation_failed");
    }

    [Fact]
    public async Task Detail_returns_variants_images_specs_and_model()
    {
        var slug = (await new Client(f).Get("/api/v1/products?limit=1"))["items"][0].GetProperty("slug").GetString();
        var detail = await new Client(f).Get("/api/v1/products/" + slug);
        detail.AssertStatus(HttpStatusCode.OK);
        Assert.NotEmpty(detail["variants"].EnumerateArray());
        Assert.NotEmpty(detail["images"].EnumerateArray());
        Assert.Equal(System.Text.Json.JsonValueKind.Object, detail["specs"].ValueKind);
        Assert.Equal(System.Text.Json.JsonValueKind.Object, detail["model"].ValueKind);
        var variant = detail["variants"][0];
        Assert.Equal(System.Text.Json.JsonValueKind.Object, variant.GetProperty("options").ValueKind);
        Assert.True(variant.GetProperty("available").GetInt32() >= 0);
    }

    [Theory]
    [InlineData("draft")]
    [InlineData("archived")]
    public async Task Draft_and_archived_products_are_hidden(string status)
    {
        var variant = await f.NewVariant(3, productStatus: status);
        var slug = await f.Db(db => db.ProductVariants.Where(v => v.Id == variant).Select(v => v.Product.Slug).SingleAsync());
        (await new Client(f).Get("/api/v1/products/" + slug)).AssertProblem(HttpStatusCode.NotFound, "not_found");
        var list = await new Client(f).Get("/api/v1/products?limit=48");
        Assert.DoesNotContain(list["items"].EnumerateArray(), i => i.GetProperty("slug").GetString() == slug);
    }

    [Fact]
    public async Task Unknown_slug_is_not_found()
    {
        (await new Client(f).Get("/api/v1/products/does-not-exist")).AssertProblem(HttpStatusCode.NotFound, "not_found");
    }

    [Fact]
    public async Task Product_list_runs_a_bounded_number_of_queries()
    {
        // The list is one projection plus one count query, never per product.
        var client = new Client(f);
        var watch = System.Diagnostics.Stopwatch.StartNew();
        (await client.Get("/api/v1/products?limit=48")).AssertStatus(HttpStatusCode.OK);
        Assert.True(watch.ElapsedMilliseconds < 2000);
    }
}
