using System.Net;
using Microsoft.EntityFrameworkCore;

namespace Store.Tests;

[Collection("api")]
public sealed class Sprint3ContractReadTests(ApiFactory f)
{
    [Fact]
    public async Task Admin_featured_read_matches_the_stored_ranks_and_is_staff_only()
    {
        var expected = await f.Db(db => db.Products.Where(p => p.FeaturedRank != null).OrderBy(p => p.FeaturedRank).ThenBy(p => p.Id).Select(p => p.Id).ToListAsync());
        foreach (var client in new[] { await f.Admin(), await f.Staff() })
        {
            var reply = await client.Get("/api/v1/admin/merchandising/featured");
            reply.AssertStatus(HttpStatusCode.OK);
            Assert.Equal(expected.Select(i => i.ToString()), reply.Body.GetProperty("productIds").Array().Select(e => e.GetString()!));
        }

        (await new Client(f).Get("/api/v1/admin/merchandising/featured")).AssertProblem(HttpStatusCode.Unauthorized, "unauthorized");
        var (customer, _, _) = await Kit.SignedIn(f);
        (await customer.Get("/api/v1/admin/merchandising/featured")).AssertProblem(HttpStatusCode.Forbidden, "forbidden");
    }

    [Fact]
    public async Task Admin_product_rows_carry_featured_rank()
    {
        var pid = await f.ProductIdOf(await f.NewVariant(1));
        await f.Db(db => db.Products.Where(p => p.Id == pid).ExecuteUpdateAsync(s => s.SetProperty(p => p.FeaturedRank, (int?)97)));
        try
        {
            var slug = await f.Db(db => db.Products.Where(p => p.Id == pid).Select(p => p.Slug).SingleAsync());
            var rows = (await (await f.Admin()).Get($"/api/v1/admin/products?q={slug}")).Items();
            var mine = Assert.Single(rows);
            Assert.Equal(97, mine.GetProperty("featuredRank").GetInt32());
        }
        finally
        {
            await f.Db(db => db.Products.Where(p => p.Id == pid).ExecuteUpdateAsync(s => s.SetProperty(p => p.FeaturedRank, (int?)null)));
        }
    }

    [Fact]
    public async Task Admin_return_detail_returns_the_row_and_404s_unknown_ids()
    {
        var placed = await f.Delivered();
        var made = await placed.RequestReturn();
        made.AssertStatus(HttpStatusCode.Created);
        var id = made["id"].GetGuid();

        var staff = await f.Staff();
        var reply = await staff.Get($"/api/v1/admin/returns/{id}");
        reply.AssertStatus(HttpStatusCode.OK);
        Assert.Equal(made["number"].GetString(), reply["number"].GetString());
        Assert.Equal(placed.CheckoutEmail, reply["email"].GetString());
        Assert.Equal("requested", reply["status"].GetString());

        (await staff.Get($"/api/v1/admin/returns/{Guid.NewGuid()}")).AssertProblem(HttpStatusCode.NotFound, "not_found");
        (await placed.Customer.Get($"/api/v1/admin/returns/{id}")).AssertProblem(HttpStatusCode.Forbidden, "forbidden");
    }
}
