using System.Net;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Store.Api.Domain;

namespace Store.Tests;

[Collection("api")]
public sealed class Sprint3CatalogTests(ApiFactory f)
{
    private async Task<Client> Staff()
    {
        var client = new Client(f);
        (await client.Post("/api/v1/auth/login", new { email = "staff@test.local", password = "test-staff-password" })).AssertStatus(HttpStatusCode.OK);
        return client;
    }

    private static string Slug() => "col-" + Guid.NewGuid().ToString("N")[..10];

    private Task<List<Guid>> ActiveIds(int take, string? kind = null) =>
        f.Db(db => db.Products.Where(p => p.Status == ProductStatus.Active && (kind == null || p.Kind == kind)).OrderBy(p => p.Slug).Select(p => p.Id).Take(take).ToListAsync());

    private static object CollectionBody(string slug, IEnumerable<Guid> ids, string status = "published", Guid? hero = null, string title = "A test collection") => new
    {
        slug, title, dek = "One line.", story = "First paragraph.\n\nSecond paragraph.", heroProductId = hero, status, sortOrder = 90, productIds = ids,
    };

    [Fact]
    public async Task Seed_has_32_active_products_with_the_locked_split_and_fit_specs()
    {
        var rows = await f.Db(db => db.Products.Include(p => p.Variants).Where(p => p.Status == ProductStatus.Active && !p.Slug.StartsWith("test-") && !p.Slug.StartsWith("adm-")).ToListAsync());
        var seeded = rows.Where(p => Store.Api.Data.Seed.CatalogData.Products.Any(s => s.Slug == p.Slug)).ToList();
        Assert.Equal(32, seeded.Count);
        Assert.Equal(16, seeded.Count(p => p.Kind == "watch"));
        Assert.Equal(8, seeded.Count(p => p.Kind == "strap"));
        Assert.Equal(8, seeded.Count(p => p.Kind is "case" or "leather"));
        foreach (var p in seeded)
        {
            var specs = JsonDocument.Parse(p.Specs).RootElement;
            if (p.Kind == "watch")
            {
                Assert.Contains(specs.GetProperty("lugWidthMm").GetInt32(), new[] { 18, 20, 22 });
            }

            if (p.Kind == "strap")
            {
                Assert.True(specs.TryGetProperty("widthMm", out _), p.Slug);
            }

            Assert.InRange(p.Variants.Count, 2, 4);
            Assert.All(p.Variants, v => Assert.InRange(v.PriceCents, 4500, 145000));
        }

        Assert.Contains(0, seeded.SelectMany(p => p.Variants).Select(v => v.StockOnHand));
        Assert.True(seeded.Count(p => p.Variants.Any(v => v.CompareAtCents != null)) >= 3);
    }

    [Fact]
    public async Task Complication_watches_carry_their_model_param()
    {
        var expected = new Dictionary<string, string>
        {
            ["cinder-chrono"] = "chronograph", ["ledger-chrono-39"] = "chronograph", ["meridian-gmt"] = "gmt", ["vesper-moonphase"] = "moonphase", ["nocturne-date-37"] = "date",
        };
        var rows = await f.Db(db => db.Products.Where(p => expected.Keys.Contains(p.Slug)).ToListAsync());
        Assert.Equal(expected.Count, rows.Count);
        foreach (var p in rows)
        {
            var model = JsonDocument.Parse(p.Model).RootElement;
            Assert.Equal(expected[p.Slug], model.GetProperty("complication").GetString());
            Assert.Equal("watch", model.GetProperty("type").GetString());
            if (expected[p.Slug] == "chronograph")
            {
                Assert.Equal(2, model.GetProperty("registers").GetInt32());
            }
        }
    }

    [Fact]
    public async Task Public_collections_list_published_only_with_cards()
    {
        var admin = await f.Admin();
        var draftSlug = Slug();
        (await admin.Post("/api/v1/admin/collections", CollectionBody(draftSlug, await ActiveIds(2), "draft"))).AssertStatus(HttpStatusCode.Created);

        var list = await new Client(f).Get("/api/v1/collections");
        list.AssertStatus(HttpStatusCode.OK);
        var slugs = list.Body.EnumerateArray().Select(c => c.GetProperty("slug").GetString()).ToList();
        Assert.Equal(["field-notes", "salt-and-steel", "after-hours", "the-travel-kit"], slugs.Where(s => s is "field-notes" or "salt-and-steel" or "after-hours" or "the-travel-kit"));
        Assert.DoesNotContain(draftSlug, slugs);
        var first = list.Body.EnumerateArray().First();
        Assert.True(first.GetProperty("productCount").GetInt32() >= 6);
        Assert.Equal(JsonValueKind.Object, first.GetProperty("heroImage").ValueKind);

        (await new Client(f).Get($"/api/v1/collections/{draftSlug}")).AssertProblem(HttpStatusCode.NotFound, "not_found");
    }

    [Fact]
    public async Task Collection_detail_has_paragraphs_and_ordered_product_cards()
    {
        var reply = await new Client(f).Get("/api/v1/collections/field-notes");
        reply.AssertStatus(HttpStatusCode.OK);
        Assert.InRange(reply["story"].GetArrayLength(), 3, 4);
        var products = reply["products"].EnumerateArray().ToList();
        Assert.InRange(products.Count, 6, 8);
        Assert.Equal("atlas-field-38", products[0].GetProperty("slug").GetString());
        Assert.Equal(products.Count, reply["productCount"].GetInt32());
        Assert.True(products[0].TryGetProperty("fromPriceCents", out _));
        (await new Client(f).Get("/api/v1/collections/nope")).AssertProblem(HttpStatusCode.NotFound, "not_found");
    }

    [Fact]
    public async Task Related_fits_matches_lug_width_to_strap_width_both_ways()
    {
        var client = new Client(f);
        var kestrel = await client.Get("/api/v1/products/kestrel-pilot-41/related");
        kestrel.AssertStatus(HttpStatusCode.OK);
        var fits = kestrel["fits"].EnumerateArray().Select(p => p.GetProperty("slug").GetString()).ToList();
        Assert.Contains("ridge-rubber-strap", fits);
        Assert.Contains("courier-canvas-strap", fits);
        Assert.Contains("tanner-leather-strap", fits);
        Assert.DoesNotContain("quill-leather-strap", fits);
        Assert.DoesNotContain("fennel-leather-strap", fits);
        Assert.All(kestrel["sameCategory"].EnumerateArray(), p => Assert.Equal("watches", p.GetProperty("category").GetProperty("slug").GetString()));
        Assert.DoesNotContain("kestrel-pilot-41", kestrel["sameCategory"].EnumerateArray().Select(p => p.GetProperty("slug").GetString()));
        Assert.True(kestrel["sameCategory"].GetArrayLength() <= 8);

        var strap = await client.Get("/api/v1/products/fennel-leather-strap/related");
        var watches = strap["fits"].EnumerateArray().Select(p => p.GetProperty("slug").GetString()).ToList();
        Assert.Contains("sable-dress-34", watches);
        Assert.Contains("lumen-dress-36", watches);
        Assert.DoesNotContain("harbor-39", watches);

        (await client.Get("/api/v1/products/voyager-watch-roll/related")).AssertStatus(HttpStatusCode.OK);
        (await client.Get("/api/v1/products/nope/related")).AssertProblem(HttpStatusCode.NotFound, "not_found");
    }

    [Fact]
    public async Task Compare_keeps_order_and_validates_the_slug_list()
    {
        var client = new Client(f);
        var ok = await client.Get("/api/v1/products/compare?slugs=quarry-42,harbor-39,sable-dress-34");
        ok.AssertStatus(HttpStatusCode.OK);
        Assert.Equal(["quarry-42", "harbor-39", "sable-dress-34"], ok.Body.EnumerateArray().Select(p => p.GetProperty("slug").GetString()));
        Assert.True(ok.Body[0].TryGetProperty("specs", out _));

        (await client.Get("/api/v1/products/compare?slugs=harbor-39")).AssertProblem(HttpStatusCode.BadRequest, "validation_failed");
        (await client.Get("/api/v1/products/compare")).AssertProblem(HttpStatusCode.BadRequest, "validation_failed");
        (await client.Get("/api/v1/products/compare?slugs=a-1,b-2,c-3,d-4")).AssertProblem(HttpStatusCode.BadRequest, "validation_failed");
        (await client.Get("/api/v1/products/compare?slugs=harbor-39,harbor-39")).AssertProblem(HttpStatusCode.BadRequest, "validation_failed");
        (await client.Get("/api/v1/products/compare?slugs=harbor-39,does-not-exist")).AssertProblem(HttpStatusCode.BadRequest, "validation_failed");

        var draft = await f.NewVariant(1, productStatus: ProductStatus.Draft);
        var draftSlug = await f.SlugOf(draft);
        (await client.Get($"/api/v1/products/compare?slugs=harbor-39,{draftSlug}")).AssertProblem(HttpStatusCode.BadRequest, "validation_failed");
    }

    [Fact]
    public async Task Admin_collection_create_replace_delete_write_audit_rows()
    {
        var admin = await f.Admin();
        var ids = await ActiveIds(3);
        var slug = Slug();
        var created = await admin.Post("/api/v1/admin/collections", CollectionBody(slug, ids, "draft", ids[0]));
        created.AssertStatus(HttpStatusCode.Created);
        var id = created["id"].GetGuid();
        Assert.Equal(ids.Select(i => i.ToString()), created["productIds"].EnumerateArray().Select(e => e.GetString()));

        var reversed = ids.AsEnumerable().Reverse().ToList();
        var replaced = await admin.Put($"/api/v1/admin/collections/{id}", CollectionBody(slug, reversed, "published", reversed[0], "Renamed"));
        replaced.AssertStatus(HttpStatusCode.OK);
        Assert.Equal("Renamed", replaced["title"].GetString());
        var get = await admin.Get($"/api/v1/admin/collections/{id}");
        Assert.Equal(reversed.Select(i => i.ToString()), get["productIds"].EnumerateArray().Select(e => e.GetString()));
        (await new Client(f).Get($"/api/v1/collections/{slug}")).AssertStatus(HttpStatusCode.OK);
        Assert.Contains(slug, (await admin.Get("/api/v1/admin/collections")).Body.EnumerateArray().Select(c => c.GetProperty("slug").GetString()));

        (await admin.Delete($"/api/v1/admin/collections/{id}")).AssertStatus(HttpStatusCode.NoContent);
        (await admin.Get($"/api/v1/admin/collections/{id}")).AssertProblem(HttpStatusCode.NotFound, "not_found");
        (await new Client(f).Get($"/api/v1/collections/{slug}")).AssertProblem(HttpStatusCode.NotFound, "not_found");

        var rows = await f.Db(db => db.AuditLog.Where(a => a.EntityType == "collection" && a.EntityId == id.ToString()).OrderBy(a => a.CreatedAt).ToListAsync());
        Assert.Equal(["collection.create", "collection.update", "collection.delete"], rows.Select(a => a.Action));
        Assert.All(rows, a => Assert.Equal(Sprint2Kit.AdminEmail, a.ActorLabel));
    }

    [Fact]
    public async Task Admin_collection_slug_must_be_unique_and_input_is_validated()
    {
        var admin = await f.Admin();
        var ids = await ActiveIds(2);
        var slug = Slug();
        (await admin.Post("/api/v1/admin/collections", CollectionBody(slug, ids))).AssertStatus(HttpStatusCode.Created);
        var dup = await admin.Post("/api/v1/admin/collections", CollectionBody(slug, ids));
        dup.AssertProblem(HttpStatusCode.Conflict, "validation_failed");
        Assert.Contains("slug", dup.Body.ToString());

        (await admin.Post("/api/v1/admin/collections", CollectionBody("Bad Slug!", ids))).AssertProblem(HttpStatusCode.BadRequest, "validation_failed");
        (await admin.Post("/api/v1/admin/collections", CollectionBody(Slug(), [Guid.NewGuid()]))).AssertProblem(HttpStatusCode.BadRequest, "validation_failed");
        (await admin.Post("/api/v1/admin/collections", CollectionBody(Slug(), [ids[0], ids[0]]))).AssertProblem(HttpStatusCode.BadRequest, "validation_failed");
        (await admin.Post("/api/v1/admin/collections", CollectionBody(Slug(), ids, "live"))).AssertProblem(HttpStatusCode.BadRequest, "validation_failed");
    }

    [Fact]
    public async Task Featured_reorder_sets_ranks_in_order_and_clears_the_rest()
    {
        var admin = await f.Admin();
        var before = await f.Db(db => db.Products.Select(p => new { p.Id, p.FeaturedRank }).ToListAsync());
        try
        {
            var ids = await ActiveIds(3, "watch");
            var reply = await admin.Put("/api/v1/admin/merchandising/featured", new { productIds = ids.AsEnumerable().Reverse() });
            reply.AssertStatus(HttpStatusCode.OK);
            var ranks = await f.Db(db => db.Products.Where(p => p.FeaturedRank != null).OrderBy(p => p.FeaturedRank).Select(p => p.Id).ToListAsync());
            Assert.Equal(ids.AsEnumerable().Reverse(), ranks);

            var cards = await new Client(f).Get("/api/v1/products?sort=featured&limit=3");
            Assert.Equal(ids.AsEnumerable().Reverse().Select(i => i.ToString()), cards.Ids());

            var many = (await ActiveIds(13)).ToList();
            (await admin.Put("/api/v1/admin/merchandising/featured", new { productIds = many })).AssertProblem(HttpStatusCode.BadRequest, "validation_failed");
            (await admin.Put("/api/v1/admin/merchandising/featured", new { productIds = new[] { Guid.NewGuid() } })).AssertProblem(HttpStatusCode.BadRequest, "validation_failed");

            Assert.True(await f.Db(db => db.AuditLog.AnyAsync(a => a.Action == "merchandising.featured")));
        }
        finally
        {
            await f.Db(async db =>
            {
                foreach (var b in before)
                {
                    await db.Products.Where(p => p.Id == b.Id).ExecuteUpdateAsync(s => s.SetProperty(p => p.FeaturedRank, b.FeaturedRank));
                }
            });
        }
    }

    [Fact]
    public async Task Staff_can_manage_collections_and_customers_get_403()
    {
        var staff = await Staff();
        var ids = await ActiveIds(2);
        var slug = Slug();
        var created = await staff.Post("/api/v1/admin/collections", CollectionBody(slug, ids));
        created.AssertStatus(HttpStatusCode.Created);
        (await staff.Get("/api/v1/admin/collections")).AssertStatus(HttpStatusCode.OK);
        (await staff.Delete($"/api/v1/admin/collections/{created["id"].GetGuid()}")).AssertStatus(HttpStatusCode.NoContent);

        var (customer, _, _) = await Kit.SignedIn(f);
        (await customer.Get("/api/v1/admin/collections")).AssertProblem(HttpStatusCode.Forbidden, "forbidden");
        (await customer.Post("/api/v1/admin/collections", CollectionBody(Slug(), ids))).AssertProblem(HttpStatusCode.Forbidden, "forbidden");
        (await customer.Put("/api/v1/admin/merchandising/featured", new { productIds = ids })).AssertProblem(HttpStatusCode.Forbidden, "forbidden");
        (await new Client(f).Get("/api/v1/admin/collections")).AssertProblem(HttpStatusCode.Unauthorized, "unauthorized");
    }
}
