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
        var ranked = await f.Db(db => db.Products.Where(p => p.FeaturedRank != null).Select(p => new { p.Id, p.FeaturedRank }).FirstOrDefaultAsync());
        var rows = (await (await f.Admin()).Get("/api/v1/admin/products?limit=100")).Items().ToList();
        Assert.All(rows, r => Assert.True(r.TryGetProperty("featuredRank", out _)));
        if (ranked is not null)
        {
            var seen = rows.FirstOrDefault(r => r.GetProperty("id").GetGuid() == ranked.Id);
            if (seen.ValueKind != System.Text.Json.JsonValueKind.Undefined)
            {
                Assert.Equal(ranked.FeaturedRank, seen.GetProperty("featuredRank").GetInt32());
            }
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
