using System.Net;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;

namespace Store.Tests;

[Collection("api")]
public sealed class AdminProductTests(ApiFactory f)
{
    private static string Url(Guid id) => $"/api/v1/admin/products/{id}";

    private async Task<(Client Admin, Guid Id, string Slug, string ETag, Reply Created)> Create(string[]? skus = null)
    {
        var admin = await f.Admin();
        var slug = Sprint2Kit.NewSlug();
        var created = await admin.Post("/api/v1/admin/products", Sprint2Kit.ProductBody(await f.CategoryId(), slug, skus));
        created.AssertStatus(HttpStatusCode.Created);
        return (admin, created["id"].GetGuid(), slug, created.ETag(), created);
    }

    [Fact]
    public async Task Create_returns_the_detail_with_an_etag_and_the_product_is_public_when_active()
    {
        var (admin, id, slug, etag, created) = await Create();
        Assert.False(string.IsNullOrEmpty(etag));
        Assert.Equal("active", created["status"].GetString());
        Assert.Equal(5, created["variants"][0].GetProperty("stockOnHand").GetInt32());
        Assert.Equal(0, created["variants"][0].GetProperty("stockReserved").GetInt32());
        var get = await admin.Get(Url(id));
        get.AssertStatus(HttpStatusCode.OK);
        Assert.Equal(etag, get.ETag());
        (await new Client(f).Get($"/api/v1/products/{slug}")).AssertStatus(HttpStatusCode.OK);
    }

    [Fact]
    public async Task Draft_products_are_not_public_but_listed_for_admin_with_counts()
    {
        var admin = await f.Admin();
        var slug = Sprint2Kit.NewSlug();
        var created = await admin.Post("/api/v1/admin/products", Sprint2Kit.ProductBody(await f.CategoryId(), slug, [slug + "-a", slug + "-b"], status: "draft"));
        created.AssertStatus(HttpStatusCode.Created);
        (await new Client(f).Get($"/api/v1/products/{slug}")).AssertProblem(HttpStatusCode.NotFound, "not_found");
        var list = await admin.Get($"/api/v1/admin/products?q={slug}&status=draft");
        list.AssertStatus(HttpStatusCode.OK);
        var item = Assert.Single(list.Items());
        Assert.Equal(2, item.GetProperty("variantCount").GetInt32());
        Assert.Equal(10, item.GetProperty("stockTotal").GetInt32());
        Assert.Equal("draft", item.GetProperty("status").GetString());
        (await admin.Get("/api/v1/admin/products?status=bogus")).AssertProblem(HttpStatusCode.BadRequest, "validation_failed");
    }

    [Fact]
    public async Task Admin_list_pages_without_gaps()
    {
        var admin = await f.Admin();
        var all = await admin.WalkIds("/api/v1/admin/products", 4);
        Assert.NotEmpty(all);
        Assert.Equal(all.Count, all.Distinct().Count());
        Assert.Equal(all, await admin.WalkIds("/api/v1/admin/products", 7));
    }

    [Fact]
    public async Task Duplicate_slug_or_sku_is_a_field_level_409()
    {
        var (admin, _, slug, _, _) = await Create();
        var dupSlug = await admin.Post("/api/v1/admin/products", Sprint2Kit.ProductBody(await f.CategoryId(), slug));
        dupSlug.AssertProblem(HttpStatusCode.Conflict, "validation_failed");
        Assert.Equal("slug", dupSlug["errors"][0].GetProperty("field").GetString());
        var dupSku = await admin.Post("/api/v1/admin/products", Sprint2Kit.ProductBody(await f.CategoryId(), Sprint2Kit.NewSlug(), [slug + "-a"]));
        dupSku.AssertProblem(HttpStatusCode.Conflict, "validation_failed");
        Assert.StartsWith("variants[0]", dupSku["errors"][0].GetProperty("field").GetString());
    }

    [Fact]
    public async Task Case_size_is_rejected_on_a_non_watch_product()
    {
        var admin = await f.Admin();
        var reply = await admin.Post("/api/v1/admin/products", Sprint2Kit.ProductBody(await f.CategoryId(), Sprint2Kit.NewSlug(), kind: "strap"));
        reply.AssertProblem(HttpStatusCode.BadRequest, "validation_failed");
        Assert.Contains("specs.caseSizeMm", reply["errors"].EnumerateArray().Select(e => e.GetProperty("field").GetString()));
    }

    [Fact]
    public async Task Invalid_bodies_list_every_failing_field()
    {
        var admin = await f.Admin();
        var reply = await admin.Post("/api/v1/admin/products", new { slug = "Bad Slug", name = "", variants = Array.Empty<object>() });
        reply.AssertProblem(HttpStatusCode.BadRequest, "validation_failed");
        var fields = reply["errors"].EnumerateArray().Select(e => e.GetProperty("field").GetString()).ToList();
        Assert.Contains("slug", fields);
        Assert.Contains("name", fields);
        Assert.Contains("variants", fields);
        (await admin.Get(Url(Guid.NewGuid()))).AssertProblem(HttpStatusCode.NotFound, "not_found");
    }

    [Theory]
    [InlineData("abc")]
    [InlineData("\"abc\"")]
    [InlineData("\"\"")]
    [InlineData("\"-1\"")]
    [InlineData("*")]
    public async Task Put_with_a_malformed_if_match_is_a_validation_failure(string header)
    {
        var (admin, id, slug, _, _) = await Create();
        var body = Sprint2Kit.ProductBody(await f.CategoryId(), slug);
        var reply = await admin.Put(Url(id), body, Sprint2Kit.IfMatch(header));
        reply.AssertProblem(HttpStatusCode.BadRequest, "validation_failed");
        Assert.Contains("If-Match", reply["errors"].EnumerateArray().Select(e => e.GetProperty("field").GetString()));
    }

    [Fact]
    public async Task Put_requires_if_match_and_a_stale_one_is_a_concurrent_edit()
    {
        var (admin, id, slug, etag, _) = await Create();
        var body = Sprint2Kit.ProductBody(await f.CategoryId(), slug);
        (await admin.Put(Url(id), body)).AssertProblem(HttpStatusCode.BadRequest, "validation_failed");
        (await admin.Put(Url(id), body, Sprint2Kit.IfMatch("\"1\""))).AssertProblem(HttpStatusCode.Conflict, "concurrent_edit");

        var ok = await admin.Put(Url(id), body, Sprint2Kit.IfMatch(etag));
        ok.AssertStatus(HttpStatusCode.OK);
        Assert.NotEqual(etag, ok.ETag());
        (await admin.Put(Url(id), body, Sprint2Kit.IfMatch(etag))).AssertProblem(HttpStatusCode.Conflict, "concurrent_edit");
        (await admin.Put(Url(Guid.NewGuid()), body, Sprint2Kit.IfMatch(etag))).AssertProblem(HttpStatusCode.NotFound, "not_found");
    }

    [Fact]
    public async Task Concurrent_puts_with_the_same_etag_let_exactly_one_win()
    {
        var (admin, id, slug, etag, _) = await Create();
        var category = await f.CategoryId();
        for (var round = 0; round < 3; round++)
        {
            var current = (await admin.Get(Url(id))).ETag();
            var replies = await Task.WhenAll(Enumerable.Range(0, 6).Select(async i =>
            {
                var body = Sprint2Kit.ProductBody(category, slug);
                var client = await f.Admin();
                return await client.Put(Url(id), JsonSerializer.Serialize(new Dictionary<string, object?>
                {
                    ["slug"] = slug, ["name"] = $"Racer {round}-{i}", ["tagline"] = "t", ["description"] = "A description long enough to read.",
                    ["categoryId"] = category, ["kind"] = "watch", ["specs"] = new { caseSizeMm = 40 }, ["model"] = new { type = "watch" },
                    ["status"] = "active", ["featuredRank"] = null, ["images"] = Array.Empty<object>(),
                    ["variants"] = new[] { new { sku = slug + "-a", name = "v", options = new { finish = "steel" }, priceCents = 10000, compareAtCents = (int?)null, stockOnHand = 5, position = 0, isActive = true } },
                }), Sprint2Kit.IfMatch(current));
            }));
            Assert.Equal(1, replies.Count(r => r.Status == HttpStatusCode.OK));
            Assert.Equal(5, replies.Count(r => r.Status == HttpStatusCode.Conflict && r.Code == "concurrent_edit"));
        }

        _ = etag;
    }

    [Fact]
    public async Task Put_matches_variants_by_sku_and_deactivates_removed_ones()
    {
        var (admin, id, slug, etag, created) = await Create();
        var keep = created["variants"][0].GetProperty("id").GetGuid();
        var body = Sprint2Kit.ProductBody(await f.CategoryId(), slug, [slug + "-a", slug + "-new"]);
        var put = await admin.Put(Url(id), body, Sprint2Kit.IfMatch(etag));
        put.AssertStatus(HttpStatusCode.OK);
        var variants = put["variants"].EnumerateArray().ToList();
        Assert.Equal(2, variants.Count);
        Assert.Equal(keep, variants.Single(v => v.GetProperty("sku").GetString() == slug + "-a").GetProperty("id").GetGuid());

        var only = Sprint2Kit.ProductBody(await f.CategoryId(), slug, [slug + "-new"]);
        var again = await admin.Put(Url(id), only, Sprint2Kit.IfMatch(put.ETag()));
        again.AssertStatus(HttpStatusCode.OK);
        var removed = again["variants"].EnumerateArray().Single(v => v.GetProperty("sku").GetString() == slug + "-a");
        Assert.False(removed.GetProperty("isActive").GetBoolean());
        Assert.Equal(keep, removed.GetProperty("id").GetGuid());
        Assert.True(await f.Db(db => db.ProductVariants.AnyAsync(v => v.Id == keep)));
    }

    [Fact]
    public async Task Stock_patch_rejects_below_reserved_and_invalidates_a_held_etag()
    {
        var (admin, id, slug, etag, created) = await Create();
        var variant = created["variants"][0].GetProperty("id").GetGuid();
        await f.Db(db => db.ProductVariants.Where(v => v.Id == variant).ExecuteUpdateAsync(s => s.SetProperty(v => v.StockReserved, 3)));
        var url = $"/api/v1/admin/variants/{variant}/stock";

        (await admin.Patch(url, new { stockOnHand = 2 })).AssertProblem(HttpStatusCode.BadRequest, "validation_failed");
        (await admin.Patch(url, new { stockOnHand = -1 })).AssertProblem(HttpStatusCode.BadRequest, "validation_failed");
        (await admin.Patch(url, new { })).AssertProblem(HttpStatusCode.BadRequest, "validation_failed");
        (await admin.Patch($"/api/v1/admin/variants/{Guid.NewGuid()}/stock", new { stockOnHand = 4 })).AssertProblem(HttpStatusCode.NotFound, "not_found");

        var ok = await admin.Patch(url, new { stockOnHand = 3 });
        ok.AssertStatus(HttpStatusCode.OK);
        Assert.Equal(3, ok["stockOnHand"].GetInt32());
        Assert.Equal(3, ok["stockReserved"].GetInt32());
        Assert.Equal(0, ok["available"].GetInt32());

        var body = Sprint2Kit.ProductBody(await f.CategoryId(), slug);
        (await admin.Put(Url(id), body, Sprint2Kit.IfMatch(etag))).AssertProblem(HttpStatusCode.Conflict, "concurrent_edit");
    }

    [Fact]
    public async Task Put_cannot_lower_stock_below_reserved()
    {
        var (admin, id, slug, etag, created) = await Create();
        var variant = created["variants"][0].GetProperty("id").GetGuid();
        await f.Db(db => db.ProductVariants.Where(v => v.Id == variant).ExecuteUpdateAsync(s => s.SetProperty(v => v.StockReserved, 4)));
        var current = (await admin.Get(Url(id))).ETag();
        var body = new Dictionary<string, object?>
        {
            ["slug"] = slug, ["name"] = "n", ["tagline"] = "t", ["description"] = "A description long enough to read.", ["categoryId"] = await f.CategoryId(),
            ["kind"] = "watch", ["specs"] = new { }, ["model"] = new { }, ["status"] = "active", ["featuredRank"] = null, ["images"] = Array.Empty<object>(),
            ["variants"] = new[] { new { sku = slug + "-a", name = "v", options = new { finish = "steel" }, priceCents = 10000, compareAtCents = (int?)null, stockOnHand = 1, position = 0, isActive = true } },
        };
        (await admin.Put(Url(id), JsonSerializer.Serialize(body), Sprint2Kit.IfMatch(current))).AssertProblem(HttpStatusCode.BadRequest, "validation_failed");
        _ = etag;
    }
}

[Collection("api")]
public sealed class AdminOrderTests(ApiFactory f)
{
    private static string Url(Guid id) => $"/api/v1/admin/orders/{id}/status";

    [Fact]
    public async Task Order_walks_the_happy_path_and_writes_an_event_per_step()
    {
        var variant = await f.NewVariant(10);
        var (_, orderId, number, _) = await f.Buyer(variant, 2);
        var admin = await f.Admin();

        var fulfilled = await admin.Post(Url(orderId), new { status = "fulfilled", note = "Packed" });
        fulfilled.AssertStatus(HttpStatusCode.OK);
        Assert.Equal("fulfilled", fulfilled["status"].GetString());
        (await admin.Post(Url(orderId), new { status = "shipped" })).AssertStatus(HttpStatusCode.OK);
        var delivered = await admin.Post(Url(orderId), new { status = "delivered" });
        delivered.AssertStatus(HttpStatusCode.OK);
        var statuses = delivered["events"].EnumerateArray().Select(e => e.GetProperty("status").GetString()).ToList();
        Assert.Equal(new[] { "fulfilled", "shipped", "delivered" }, statuses.TakeLast(3));
        Assert.Contains(delivered["events"].EnumerateArray(), e => e.GetProperty("note").GetString() == "Packed");

        var detail = await admin.Get($"/api/v1/admin/orders/{orderId}");
        detail.AssertStatus(HttpStatusCode.OK);
        Assert.Equal(number, detail["number"].GetString());
        Assert.Equal(8, (await f.Variant(variant)).StockOnHand);
    }

    [Theory]
    [InlineData("paid", "shipped")]
    [InlineData("paid", "delivered")]
    [InlineData("paid", "paid")]
    [InlineData("fulfilled", "delivered")]
    [InlineData("fulfilled", "paid")]
    [InlineData("shipped", "cancelled")]
    [InlineData("delivered", "shipped")]
    [InlineData("cancelled", "paid")]
    [InlineData("expired", "paid")]
    [InlineData("pending_payment", "fulfilled")]
    public async Task Disallowed_transitions_are_409_and_change_nothing(string from, string to)
    {
        var variant = await f.NewVariant(10);
        var (_, orderId, _, _) = await f.Buyer(variant);
        await f.SetOrderStatus(orderId, from);
        var events = await f.Db(db => db.OrderEvents.CountAsync(e => e.OrderId == orderId));
        var admin = await f.Admin();
        (await admin.Post(Url(orderId), new { status = to })).AssertProblem(HttpStatusCode.Conflict, "invalid_status_transition");
        Assert.Equal(from, await f.Db(db => db.Orders.Where(o => o.Id == orderId).Select(o => o.Status).SingleAsync()));
        Assert.Equal(events, await f.Db(db => db.OrderEvents.CountAsync(e => e.OrderId == orderId)));
    }

    [Theory]
    [InlineData("paid")]
    [InlineData("fulfilled")]
    public async Task Cancel_restocks_and_records_the_event(string from)
    {
        var variant = await f.NewVariant(10);
        var (_, orderId, _, _) = await f.Buyer(variant, 3);
        Assert.Equal(7, (await f.Variant(variant)).StockOnHand);
        await f.SetOrderStatus(orderId, from);
        var admin = await f.Admin();
        var cancelled = await admin.Post(Url(orderId), new { status = "cancelled", note = "Customer asked" });
        cancelled.AssertStatus(HttpStatusCode.OK);
        Assert.Equal("cancelled", cancelled["status"].GetString());
        Assert.Equal(10, (await f.Variant(variant)).StockOnHand);
        Assert.Equal("cancelled", cancelled["events"].EnumerateArray().Last().GetProperty("status").GetString());
        (await admin.Post(Url(orderId), new { status = "cancelled" })).AssertProblem(HttpStatusCode.Conflict, "invalid_status_transition");
        Assert.Equal(10, (await f.Variant(variant)).StockOnHand);
    }

    [Fact]
    public async Task Concurrent_cancels_restock_exactly_once()
    {
        var variant = await f.NewVariant(10);
        var (_, orderId, _, _) = await f.Buyer(variant, 2);
        var admin = await f.Admin();
        var replies = await Task.WhenAll(Enumerable.Range(0, 5).Select(_ => admin.Post(Url(orderId), new { status = "cancelled" })));
        Assert.Equal(1, replies.Count(r => r.Status == HttpStatusCode.OK));
        Assert.All(replies.Where(r => r.Status != HttpStatusCode.OK), r => r.AssertProblem(HttpStatusCode.Conflict, "invalid_status_transition"));
        Assert.Equal(10, (await f.Variant(variant)).StockOnHand);
    }

    [Fact]
    public async Task Invalid_input_and_unknown_orders()
    {
        var variant = await f.NewVariant(5);
        var (_, orderId, _, _) = await f.Buyer(variant);
        var admin = await f.Admin();
        (await admin.Post(Url(orderId), new { status = "teleported" })).AssertProblem(HttpStatusCode.BadRequest, "validation_failed");
        (await admin.Post(Url(orderId), new { })).AssertProblem(HttpStatusCode.BadRequest, "validation_failed");
        (await admin.Post(Url(orderId), new { status = "fulfilled", note = new string('x', 281) })).AssertProblem(HttpStatusCode.BadRequest, "validation_failed");
        (await admin.Post(Url(Guid.NewGuid()), new { status = "fulfilled" })).AssertProblem(HttpStatusCode.NotFound, "not_found");
        (await admin.Get($"/api/v1/admin/orders/{Guid.NewGuid()}")).AssertProblem(HttpStatusCode.NotFound, "not_found");
    }

    [Fact]
    public async Task List_filters_by_status_number_and_email_and_pages()
    {
        var variant = await f.NewVariant(10);
        var (_, orderId, number, email) = await f.Buyer(variant, checkoutEmail: $"find-{Guid.NewGuid():N}@test.local");
        var checkoutEmail = await f.Db(db => db.Orders.Where(o => o.Id == orderId).Select(o => o.Email).SingleAsync());
        _ = email;
        var admin = await f.Admin();

        var byNumber = await admin.Get($"/api/v1/admin/orders?q={number}");
        Assert.Equal(orderId.ToString(), Assert.Single(byNumber.Ids()));
        var byEmail = await admin.Get($"/api/v1/admin/orders?q={Uri.EscapeDataString(checkoutEmail[..10].ToUpperInvariant())}");
        Assert.Contains(orderId.ToString(), byEmail.Ids());
        Assert.Equal(checkoutEmail, byNumber.Items()[0].GetProperty("email").GetString());
        Assert.Equal(1, byNumber.Items()[0].GetProperty("itemCount").GetInt32());

        var paid = await admin.Get("/api/v1/admin/orders?status=paid&limit=48");
        Assert.All(paid.Items(), i => Assert.Equal("paid", i.GetProperty("status").GetString()));
        var all = await admin.WalkIds("/api/v1/admin/orders", 3);
        Assert.Equal(all.Count, all.Distinct().Count());
        Assert.Contains(orderId.ToString(), all);
        (await admin.Get("/api/v1/admin/orders?status=bogus")).AssertProblem(HttpStatusCode.BadRequest, "validation_failed");
    }
}

[Collection("api")]
public sealed class AdminReviewTests(ApiFactory f)
{
    [Fact]
    public async Task Hiding_and_republishing_recomputes_the_product_aggregate()
    {
        var variant = await f.NewVariant(20);
        var slug = await f.SlugOf(variant);
        var productId = await f.ProductIdOf(variant);
        var ids = new List<Guid>();
        foreach (var rating in new[] { 5, 3 })
        {
            var (buyer, _, _, _) = await f.Buyer(variant);
            var posted = await buyer.Post($"/api/v1/products/{slug}/reviews", new { rating, title = "Review " + rating, body = "Long enough body text for the rating." });
            posted.AssertStatus(HttpStatusCode.Created);
            ids.Add(posted["id"].GetGuid());
        }

        var admin = await f.Admin();
        async Task<(decimal Avg, int Count)> Aggregate() => await f.Db(async db =>
        {
            var p = await db.Products.AsNoTracking().SingleAsync(x => x.Id == productId);
            return (p.RatingAvg, p.RatingCount);
        });

        Assert.Equal((4.00m, 2), await Aggregate());
        var hidden = await admin.Patch($"/api/v1/admin/reviews/{ids[0]}", new { status = "hidden" });
        hidden.AssertStatus(HttpStatusCode.OK);
        Assert.Equal("hidden", hidden["status"].GetString());
        Assert.Equal(slug, hidden["productSlug"].GetString());
        Assert.Equal((3.00m, 1), await Aggregate());
        Assert.Equal(1, (await new Client(f).Get($"/api/v1/products/{slug}/reviews"))["summary"].GetProperty("count").GetInt32());

        (await admin.Patch($"/api/v1/admin/reviews/{ids[1]}", new { status = "hidden" })).AssertStatus(HttpStatusCode.OK);
        Assert.Equal((0m, 0), await Aggregate());
        (await admin.Patch($"/api/v1/admin/reviews/{ids[0]}", new { status = "published" })).AssertStatus(HttpStatusCode.OK);
        Assert.Equal((5.00m, 1), await Aggregate());
    }

    [Fact]
    public async Task List_filters_by_status_and_validates_input()
    {
        var variant = await f.NewVariant(20);
        var slug = await f.SlugOf(variant);
        var (buyer, _, _, _) = await f.Buyer(variant);
        var id = (await buyer.Post($"/api/v1/products/{slug}/reviews", new { rating = 4, title = "Decent", body = "Long enough body text for the rating." }))["id"].GetGuid();
        var admin = await f.Admin();
        (await admin.Patch($"/api/v1/admin/reviews/{id}", new { status = "hidden" })).AssertStatus(HttpStatusCode.OK);

        var hidden = await admin.Get("/api/v1/admin/reviews?status=hidden&limit=48");
        hidden.AssertStatus(HttpStatusCode.OK);
        Assert.Contains(id.ToString(), hidden.Ids());
        Assert.All(hidden.Items(), i => Assert.Equal("hidden", i.GetProperty("status").GetString()));
        Assert.DoesNotContain(id.ToString(), (await admin.Get("/api/v1/admin/reviews?status=published&limit=48")).Ids());
        var all = await admin.WalkIds("/api/v1/admin/reviews", 1);
        Assert.Equal(all.Count, all.Distinct().Count());

        (await admin.Get("/api/v1/admin/reviews?status=bogus")).AssertProblem(HttpStatusCode.BadRequest, "validation_failed");
        (await admin.Patch($"/api/v1/admin/reviews/{id}", new { status = "bogus" })).AssertProblem(HttpStatusCode.BadRequest, "validation_failed");
        (await admin.Patch($"/api/v1/admin/reviews/{Guid.NewGuid()}", new { status = "hidden" })).AssertProblem(HttpStatusCode.NotFound, "not_found");
    }
}
