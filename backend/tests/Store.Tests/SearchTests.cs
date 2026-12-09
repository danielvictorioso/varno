using System.Net;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;

namespace Store.Tests;

/// <summary>Own database per class: these tests count the whole catalog.</summary>
public sealed class SearchTests(ApiFactory f) : IClassFixture<ApiFactory>, IAsyncLifetime
{
    private sealed record Seed(Guid Id, string Slug, string? Material, int? CaseSize, int MinPrice, bool InStock, decimal Rating, int RatingCount);

    public async Task InitializeAsync()
    {
        // Give a few products distinct ratings so the rating sort has something to order.
        await f.Db(async db =>
        {
            var products = await db.Products.OrderBy(p => p.Slug).ToListAsync();
            for (var i = 0; i < products.Count; i++)
            {
                products[i].RatingAvg = (i % 4) + 1m + (i % 2) * 0.5m;
                products[i].RatingCount = (i % 3) * 5;
            }

            await db.SaveChangesAsync();
        });
    }

    public Task DisposeAsync() => Task.CompletedTask;

    private async Task<List<Seed>> Catalog() => await f.Db(async db =>
    {
        var rows = await db.Products.AsNoTracking().Where(p => p.Status == "active")
            .Select(p => new
            {
                p.Id, p.Slug, p.Kind, p.Specs, p.RatingAvg, p.RatingCount,
                Min = p.Variants.Where(v => v.IsActive).Min(v => (int?)v.PriceCents),
                Stock = p.Variants.Any(v => v.IsActive && v.StockOnHand - v.StockReserved > 0),
            }).ToListAsync();
        return rows.Select(r =>
        {
            var specs = JsonDocument.Parse(r.Specs).RootElement;
            var material = specs.TryGetProperty("material", out var m) ? m.GetString() : null;
            int? size = r.Kind == "watch" && specs.TryGetProperty("caseSizeMm", out var c) ? c.GetInt32() : null;
            return new Seed(r.Id, r.Slug, material, size, r.Min ?? 0, r.Stock, r.RatingAvg, r.RatingCount);
        }).ToList();
    });

    private static List<(string, int)> Counts(IEnumerable<Seed> set, Func<Seed, string?> key) =>
        [.. set.Where(s => key(s) is not null).GroupBy(s => key(s)!.ToLowerInvariant()).Select(g => (g.Key, g.Count())).OrderBy(x => x.Item1)];

    private static List<(string, int)> Facet(JsonElement arr) =>
        [.. arr.EnumerateArray().Select(e => (e.GetProperty("value").ToString().ToLowerInvariant(), e.GetProperty("count").GetInt32())).OrderBy(x => x.Item1)];

    [Fact]
    public async Task Every_sort_pages_through_the_whole_catalog_without_gaps_or_duplicates()
    {
        var client = new Client(f);
        var all = await Catalog();
        Assert.True(all.Count >= 14);
        foreach (var sort in new[] { "featured", "newest", "price_asc", "price_desc", "rating" })
        {
            var single = (await client.Get($"/api/v1/products?sort={sort}&limit=48")).Ids();
            Assert.Equal(all.Count, single.Count);
            foreach (var size in new[] { 1, 4, 5 })
            {
                var paged = await client.WalkIds($"/api/v1/products?sort={sort}", size);
                Assert.Equal(single, paged);
                Assert.Equal(paged.Count, paged.Distinct().Count());
            }

            Assert.Equal(all.Select(a => a.Id.ToString()).Order(), single.Order());
        }
    }

    [Fact]
    public async Task Price_and_rating_sorts_are_ordered_by_their_key()
    {
        var client = new Client(f);
        var all = await Catalog();
        var byId = all.ToDictionary(a => a.Id.ToString());

        var asc = (await client.Get("/api/v1/products?sort=price_asc&limit=48")).Ids().Select(i => byId[i].MinPrice).ToList();
        Assert.Equal(asc.Order(), asc);
        var desc = (await client.Get("/api/v1/products?sort=price_desc&limit=48")).Ids().Select(i => byId[i].MinPrice).ToList();
        Assert.Equal(desc.OrderDescending(), desc);

        var rating = (await client.Get("/api/v1/products?sort=rating&limit=48")).Ids().Select(i => (byId[i].Rating, byId[i].RatingCount)).ToList();
        Assert.Equal(rating.OrderByDescending(r => r.Rating).ThenByDescending(r => r.RatingCount), rating);

        var newest = (await client.Get("/api/v1/products?sort=newest&limit=48")).Items()
            .Select(i => i.GetProperty("id").GetString()!).ToList();
        Assert.Equal(all.Count, newest.Count);
    }

    [Fact]
    public async Task A_non_watch_product_with_a_case_size_never_yields_a_case_size_facet()
    {
        await f.Db(async db =>
        {
            var strap = await db.Products.FirstAsync(p => p.Kind == "strap");
            var specs = JsonSerializer.Deserialize<Dictionary<string, object?>>(strap.Specs) ?? [];
            specs["caseSizeMm"] = 99;
            strap.Specs = JsonSerializer.Serialize(specs);
            await db.SaveChangesAsync();
        });
        var reply = await new Client(f).Get("/api/v1/products?limit=1");
        reply.AssertStatus(HttpStatusCode.OK);
        Assert.DoesNotContain("99", Facet(reply["facets"].GetProperty("caseSizes")).Select(x => x.Item1));
    }

    [Fact]
    public async Task Facets_without_filters_cover_the_whole_catalog()
    {
        var all = await Catalog();
        var reply = await new Client(f).Get("/api/v1/products?limit=1");
        reply.AssertStatus(HttpStatusCode.OK);
        Assert.Equal(all.Count, reply["total"].GetInt32());
        var facets = reply["facets"];
        Assert.Equal(Counts(all, s => s.Material), Facet(facets.GetProperty("materials")));
        Assert.Equal(Counts(all.Where(s => s.CaseSize is not null), s => s.CaseSize.ToString()), Facet(facets.GetProperty("caseSizes")));
        Assert.Equal(all.Min(a => a.MinPrice), facets.GetProperty("priceRange").GetProperty("min").GetInt32());
        Assert.Equal(all.Max(a => a.MinPrice), facets.GetProperty("priceRange").GetProperty("max").GetInt32());
    }

    [Fact]
    public async Task Facets_are_disjunctive_each_ignores_its_own_filter_only()
    {
        var all = await Catalog();
        var client = new Client(f);

        // material=steel AND caseSize=40 AND price band
        var reply = await client.Get("/api/v1/products?material=steel&caseSize=40&priceMin=60000&priceMax=100000&limit=48");
        reply.AssertStatus(HttpStatusCode.OK);

        bool Mat(Seed s) => string.Equals(s.Material, "steel", StringComparison.OrdinalIgnoreCase);
        bool Size(Seed s) => s.CaseSize == 40;
        bool Price(Seed s) => s.MinPrice is >= 60000 and <= 100000;

        var expectedTotal = all.Where(s => Mat(s) && Size(s) && Price(s)).ToList();
        Assert.Equal(expectedTotal.Count, reply["total"].GetInt32());
        Assert.Equal(expectedTotal.Select(s => s.Id.ToString()).Order(), reply.Ids().Order());

        var facets = reply["facets"];
        Assert.Equal(Counts(all.Where(s => Size(s) && Price(s)), s => s.Material), Facet(facets.GetProperty("materials")));
        Assert.Equal(Counts(all.Where(s => Mat(s) && Price(s) && s.CaseSize is not null), s => s.CaseSize.ToString()), Facet(facets.GetProperty("caseSizes")));
        var range = all.Where(s => Mat(s) && Size(s)).ToList();
        Assert.Equal(range.Min(s => s.MinPrice), facets.GetProperty("priceRange").GetProperty("min").GetInt32());
        Assert.Equal(range.Max(s => s.MinPrice), facets.GetProperty("priceRange").GetProperty("max").GetInt32());
    }

    [Fact]
    public async Task Repeated_material_and_case_size_values_are_ored_and_case_insensitive()
    {
        var all = await Catalog();
        var reply = await new Client(f).Get("/api/v1/products?material=STEEL&material=titanium&caseSize=38&caseSize=41&limit=48");
        var expected = all.Where(s => s.Material is not null && (s.Material.Equals("steel", StringComparison.OrdinalIgnoreCase)
            || s.Material.Equals("titanium", StringComparison.OrdinalIgnoreCase)) && s.CaseSize is 38 or 41).ToList();
        Assert.NotEmpty(expected);
        Assert.Equal(expected.Select(s => s.Id.ToString()).Order(), reply.Ids().Order());
        Assert.Equal(expected.Count, reply["total"].GetInt32());
    }

    [Fact]
    public async Task Price_filter_uses_the_cheapest_active_variant_and_keeps_the_price_range_wide()
    {
        var all = await Catalog();
        var reply = await new Client(f).Get("/api/v1/products?priceMin=50000&priceMax=90000&limit=48");
        var expected = all.Where(s => s.MinPrice is >= 50000 and <= 90000).Select(s => s.Id.ToString()).Order().ToList();
        Assert.Equal(expected, reply.Ids().Order());
        Assert.All(reply.Items(), i => Assert.InRange(i.GetProperty("fromPriceCents").GetInt32(), 50000, 90000));
        var range = reply["facets"].GetProperty("priceRange");
        Assert.Equal(all.Min(a => a.MinPrice), range.GetProperty("min").GetInt32());
        Assert.Equal(all.Max(a => a.MinPrice), range.GetProperty("max").GetInt32());
    }

    [Fact]
    public async Task In_stock_hides_products_with_nothing_available_and_category_narrows()
    {
        var soldOut = await f.NewVariant(0);
        var slug = await f.SlugOf(soldOut);
        var client = new Client(f);
        var everything = await client.Get("/api/v1/products?limit=48");
        var inStock = await client.Get("/api/v1/products?inStock=true&limit=48");
        Assert.Contains(everything.Items(), i => i.GetProperty("slug").GetString() == slug);
        Assert.DoesNotContain(inStock.Items(), i => i.GetProperty("slug").GetString() == slug);
        Assert.All(inStock.Items(), i => Assert.True(i.GetProperty("inStock").GetBoolean()));
        Assert.Equal(inStock.Items().Count, inStock["total"].GetInt32());

        var straps = await client.Get("/api/v1/products?category=straps&limit=48");
        Assert.All(straps.Items(), i => Assert.Equal("straps", i.GetProperty("category").GetProperty("slug").GetString()));
        Assert.Equal(straps.Items().Count, straps["total"].GetInt32());
    }

    [Fact]
    public async Task Text_search_ranks_by_relevance_and_supports_websearch_syntax()
    {
        var client = new Client(f);
        var moon = await client.Get("/api/v1/products?q=moonphase");
        moon.AssertStatus(HttpStatusCode.OK);
        Assert.Equal("vesper-moonphase", moon.Items()[0].GetProperty("slug").GetString());

        var steel = await client.Get("/api/v1/products?q=steel&limit=48");
        Assert.NotEmpty(steel.Items());
        Assert.Equal(steel.Items().Count, steel["total"].GetInt32());

        var titanium = (await client.Get("/api/v1/products?q=titanium&limit=48")).Items().Select(i => i.GetProperty("slug").GetString()).ToList();
        Assert.Contains("cinder-chrono", titanium);
        var excluded = (await client.Get("/api/v1/products?q=" + Uri.EscapeDataString("titanium -chronograph") + "&limit=48")).Items().Select(i => i.GetProperty("slug").GetString()).ToList();
        Assert.DoesNotContain("cinder-chrono", excluded);
        Assert.NotEmpty(excluded);

        Assert.Empty((await client.Get("/api/v1/products?q=zzzzqqqq")).Items());
        Assert.Equal(0, (await client.Get("/api/v1/products?q=zzzzqqqq"))["total"].GetInt32());
    }

    [Fact]
    public async Task Relevance_order_is_stable_across_pages_and_explicit_sort_wins_over_relevance()
    {
        var client = new Client(f);
        var single = (await client.Get("/api/v1/products?q=watch&limit=48")).Ids();
        Assert.True(single.Count > 3);
        Assert.Equal(single, await client.WalkIds("/api/v1/products?q=watch", 2));

        var priced = await client.Get("/api/v1/products?q=watch&sort=price_asc&limit=48");
        var prices = priced.Items().Select(i => i.GetProperty("fromPriceCents").GetInt32()).ToList();
        Assert.Equal(prices.Order(), prices);
        var walked = await client.WalkIds("/api/v1/products?q=watch&sort=price_asc", 3);
        Assert.Equal(priced.Ids(), walked);
    }

    [Fact]
    public async Task A_cursor_from_another_sort_or_filter_set_is_rejected()
    {
        var client = new Client(f);
        var cursor = (await client.Get("/api/v1/products?sort=newest&limit=2")).Next()!;
        var enc = Uri.EscapeDataString(cursor);
        (await client.Get($"/api/v1/products?sort=price_asc&limit=2&cursor={enc}")).AssertProblem(HttpStatusCode.BadRequest, "validation_failed");
        (await client.Get($"/api/v1/products?sort=newest&category=straps&limit=2&cursor={enc}")).AssertProblem(HttpStatusCode.BadRequest, "validation_failed");
        (await client.Get($"/api/v1/products?sort=newest&material=steel&limit=2&cursor={enc}")).AssertProblem(HttpStatusCode.BadRequest, "validation_failed");
        (await client.Get($"/api/v1/products?sort=newest&limit=2&cursor={enc}")).AssertStatus(HttpStatusCode.OK);
        (await client.Get("/api/v1/products?cursor=not-a-cursor")).AssertProblem(HttpStatusCode.BadRequest, "validation_failed");
    }

    [Fact]
    public async Task Invalid_query_values_are_validation_failures()
    {
        var client = new Client(f);
        (await client.Get("/api/v1/products?q=" + new string('x', 101))).AssertProblem(HttpStatusCode.BadRequest, "validation_failed");
        (await client.Get("/api/v1/products?q=" + new string('x', 100))).AssertStatus(HttpStatusCode.OK);
        (await client.Get("/api/v1/products?sort=cheapest")).AssertProblem(HttpStatusCode.BadRequest, "validation_failed");
        (await client.Get("/api/v1/products?priceMin=-1")).AssertProblem(HttpStatusCode.BadRequest, "validation_failed");
        (await client.Get("/api/v1/products?priceMin=900&priceMax=100")).AssertProblem(HttpStatusCode.BadRequest, "validation_failed");
        (await client.Get("/api/v1/products?limit=49")).AssertProblem(HttpStatusCode.BadRequest, "validation_failed");
        (await client.Get("/api/v1/products?caseSize=abc")).AssertProblem(HttpStatusCode.BadRequest, "validation_failed");
    }

    [Fact]
    public async Task Search_text_with_sql_metacharacters_is_just_text()
    {
        var client = new Client(f);
        (await client.Get("/api/v1/products?q=" + Uri.EscapeDataString("'; DROP TABLE products; --"))).AssertStatus(HttpStatusCode.OK);
        (await client.Get("/api/v1/products?material=" + Uri.EscapeDataString("x' OR '1'='1"))).AssertStatus(HttpStatusCode.OK);
        Assert.True((await client.Get("/api/v1/products?limit=1"))["total"].GetInt32() >= 14);
    }
}
