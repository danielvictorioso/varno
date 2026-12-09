using System.Net;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;

namespace Store.Tests;

[Collection("api")]
public sealed class ReviewTests(ApiFactory f)
{
    private static object Body(int rating = 5, string title = "Lovely watch", string body = "Wears well and keeps good time all week long.") =>
        new { rating, title, body };

    private async Task<(Guid Variant, string Slug)> Product()
    {
        var v = await f.NewVariant(20);
        return (v, await f.SlugOf(v));
    }

    [Fact]
    public async Task Anonymous_sees_an_empty_summary_and_not_signed_in()
    {
        var (_, slug) = await Product();
        var reply = await new Client(f).Get($"/api/v1/products/{slug}/reviews");
        reply.AssertStatus(HttpStatusCode.OK);
        Assert.Empty(reply.Items());
        Assert.Equal(JsonValueKind.Null, reply["nextCursor"].ValueKind);
        Assert.Equal(0, reply["summary"].GetProperty("count").GetInt32());
        Assert.Equal(0m, reply["summary"].GetProperty("avg").GetDecimal());
        var dist = reply["summary"].GetProperty("distribution");
        Assert.Equal(["1", "2", "3", "4", "5"], dist.EnumerateObject().Select(p => p.Name).ToArray());
        Assert.All(dist.EnumerateObject(), p => Assert.Equal(0, p.Value.GetInt32()));
        Assert.False(reply["viewer"].GetProperty("canReview").GetBoolean());
        Assert.Equal("not_signed_in", reply["viewer"].GetProperty("reason").GetString());
    }

    [Fact]
    public async Task Unknown_or_inactive_product_is_not_found()
    {
        var client = new Client(f);
        (await client.Get("/api/v1/products/nope-nope/reviews")).AssertProblem(HttpStatusCode.NotFound, "not_found");
        var draft = await f.NewVariant(5, productStatus: "draft");
        (await client.Get($"/api/v1/products/{await f.SlugOf(draft)}/reviews")).AssertProblem(HttpStatusCode.NotFound, "not_found");
        var (user, _, _) = await Kit.SignedIn(f);
        (await user.Post($"/api/v1/products/{await f.SlugOf(draft)}/reviews", Body())).AssertProblem(HttpStatusCode.NotFound, "not_found");
    }

    [Fact]
    public async Task Posting_needs_a_session()
    {
        var (_, slug) = await Product();
        (await new Client(f).Post($"/api/v1/products/{slug}/reviews", Body())).AssertProblem(HttpStatusCode.Unauthorized, "unauthorized");
    }

    [Fact]
    public async Task Non_buyer_is_refused_and_told_why()
    {
        var (_, slug) = await Product();
        var (user, _, _) = await Kit.SignedIn(f);
        var list = await user.Get($"/api/v1/products/{slug}/reviews");
        Assert.False(list["viewer"].GetProperty("canReview").GetBoolean());
        Assert.Equal("not_verified_buyer", list["viewer"].GetProperty("reason").GetString());
        (await user.Post($"/api/v1/products/{slug}/reviews", Body())).AssertProblem(HttpStatusCode.Forbidden, "not_verified_buyer");
    }

    [Theory]
    [InlineData("pending_payment", false)]
    [InlineData("expired", false)]
    [InlineData("cancelled", false)]
    [InlineData("paid", true)]
    [InlineData("fulfilled", true)]
    [InlineData("shipped", true)]
    [InlineData("delivered", true)]
    public async Task Only_paid_family_orders_make_a_verified_buyer(string status, bool eligible)
    {
        var (variant, slug) = await Product();
        var (client, email, _) = await Kit.SignedIn(f);
        var (_, order) = await f.PlaceOrderAs(client, variant, 1, null);
        await f.SetOrderStatus(order["orderId"].GetGuid(), status);

        var list = await client.Get($"/api/v1/products/{slug}/reviews");
        Assert.Equal(eligible, list["viewer"].GetProperty("canReview").GetBoolean());
        Assert.Equal(eligible ? JsonValueKind.Null : JsonValueKind.String, list["viewer"].GetProperty("reason").ValueKind);
        var post = await client.Post($"/api/v1/products/{slug}/reviews", Body());
        if (eligible)
        {
            post.AssertStatus(HttpStatusCode.Created);
        }
        else
        {
            post.AssertProblem(HttpStatusCode.Forbidden, "not_verified_buyer");
        }

        Assert.NotNull(email);
    }

    [Fact]
    public async Task A_buyer_of_another_product_is_not_eligible()
    {
        var (_, slug) = await Product();
        var (other, _) = await Product();
        var (client, _, _, _) = await f.Buyer(other);
        (await client.Post($"/api/v1/products/{slug}/reviews", Body())).AssertProblem(HttpStatusCode.Forbidden, "not_verified_buyer");
    }

    [Fact]
    public async Task Verified_buyer_reviews_once_and_the_aggregate_follows()
    {
        var (variant, slug) = await Product();
        var (client, _, _, _) = await f.Buyer(variant);

        var before = await client.Get($"/api/v1/products/{slug}/reviews");
        Assert.True(before["viewer"].GetProperty("canReview").GetBoolean());

        var created = await client.Post($"/api/v1/products/{slug}/reviews", new { rating = 4, title = "  Solid  ", body = "  Keeps time and the bracelet is comfortable.  " });
        created.AssertStatus(HttpStatusCode.Created);
        Assert.Equal(4, created["rating"].GetInt32());
        Assert.Equal("Solid", created["title"].GetString());
        Assert.Equal("Keeps time and the bracelet is comfortable.", created["body"].GetString());
        Assert.Equal("Test User", created["authorName"].GetString());
        Assert.False(string.IsNullOrEmpty(created["id"].GetString()));
        Assert.False(created.Body.TryGetProperty("status", out _));

        var after = await client.Get($"/api/v1/products/{slug}/reviews");
        Assert.Single(after.Items());
        Assert.Equal(4m, after["summary"].GetProperty("avg").GetDecimal());
        Assert.Equal(1, after["summary"].GetProperty("count").GetInt32());
        Assert.Equal(1, after["summary"].GetProperty("distribution").GetProperty("4").GetInt32());
        Assert.False(after["viewer"].GetProperty("canReview").GetBoolean());
        Assert.Equal("review_exists", after["viewer"].GetProperty("reason").GetString());

        (await client.Post($"/api/v1/products/{slug}/reviews", Body())).AssertProblem(HttpStatusCode.Conflict, "review_exists");
        var product = await f.Db(db => db.Products.AsNoTracking().SingleAsync(p => p.Slug == slug));
        Assert.Equal(4m, product.RatingAvg);
        Assert.Equal(1, product.RatingCount);
    }

    [Fact]
    public async Task Aggregates_are_recomputed_across_reviewers_with_two_decimals()
    {
        var (variant, slug) = await Product();
        foreach (var rating in new[] { 5, 4, 4 })
        {
            var (client, _, _, _) = await f.Buyer(variant);
            (await client.Post($"/api/v1/products/{slug}/reviews", Body(rating))).AssertStatus(HttpStatusCode.Created);
        }

        var list = await new Client(f).Get($"/api/v1/products/{slug}/reviews");
        Assert.Equal(3, list["summary"].GetProperty("count").GetInt32());
        Assert.Equal(4.33m, list["summary"].GetProperty("avg").GetDecimal());
        Assert.Equal(2, list["summary"].GetProperty("distribution").GetProperty("4").GetInt32());
        Assert.Equal(1, list["summary"].GetProperty("distribution").GetProperty("5").GetInt32());
        var detail = await new Client(f).Get($"/api/v1/products/{slug}");
        Assert.Equal(4.33m, detail["ratingAvg"].GetDecimal());
        Assert.Equal(3, detail["ratingCount"].GetInt32());
    }

    [Theory]
    [InlineData(0, "Good title", "A perfectly long enough body text here.", "rating")]
    [InlineData(6, "Good title", "A perfectly long enough body text here.", "rating")]
    [InlineData(5, "ab", "A perfectly long enough body text here.", "title")]
    [InlineData(5, "  ab  ", "A perfectly long enough body text here.", "title")]
    [InlineData(5, "Good title", "too short", "body")]
    [InlineData(5, "Good title", "      nineteen chars xx      ", "body")]
    public async Task Invalid_reviews_list_the_failing_field(int rating, string title, string body, string field)
    {
        var (variant, slug) = await Product();
        var (client, _, _, _) = await f.Buyer(variant);
        var reply = (await client.Post($"/api/v1/products/{slug}/reviews", new { rating, title, body })).AssertProblem(HttpStatusCode.BadRequest, "validation_failed");
        Assert.Contains(reply["errors"].EnumerateArray(), e => e.GetProperty("field").GetString() == field);
    }

    [Fact]
    public async Task Length_limits_are_inclusive()
    {
        var (variant, slug) = await Product();
        var (client, _, _, _) = await f.Buyer(variant);
        var tooLong = await client.Post($"/api/v1/products/{slug}/reviews", new { rating = 5, title = new string('t', 81), body = new string('b', 2001) });
        tooLong.AssertProblem(HttpStatusCode.BadRequest, "validation_failed");
        Assert.Equal(2, tooLong["errors"].GetArrayLength());
        (await client.Post($"/api/v1/products/{slug}/reviews", new { rating = 1, title = new string('t', 80), body = new string('b', 2000) })).AssertStatus(HttpStatusCode.Created);
    }

    [Fact]
    public async Task Two_concurrent_posts_from_one_buyer_create_exactly_one_review()
    {
        var (variant, slug) = await Product();
        var (client, _, _, _) = await f.Buyer(variant);
        var replies = await Task.WhenAll(Enumerable.Range(0, 4).Select(_ => client.Post($"/api/v1/products/{slug}/reviews", Body())));
        Assert.Equal(1, replies.Count(r => r.Status == HttpStatusCode.Created));
        Assert.Equal(3, replies.Count(r => r.Status == HttpStatusCode.Conflict));
        Assert.All(replies.Where(r => r.Status == HttpStatusCode.Conflict), r => Assert.Equal("review_exists", r.Code));
        var product = await f.Db(db => db.Products.AsNoTracking().SingleAsync(p => p.Slug == slug));
        Assert.Equal(1, product.RatingCount);
        Assert.Equal(1, await f.Db(db => db.Reviews.CountAsync(r => r.ProductId == product.Id)));
    }

    [Fact]
    public async Task Concurrent_reviews_from_different_buyers_keep_the_aggregate_exact()
    {
        var (variant, slug) = await Product();
        var buyers = new List<Client>();
        for (var i = 0; i < 4; i++)
        {
            buyers.Add((await f.Buyer(variant)).Client);
        }

        var ratings = new[] { 5, 3, 2, 1 };
        var replies = await Task.WhenAll(buyers.Select((b, i) => b.Post($"/api/v1/products/{slug}/reviews", Body(ratings[i]))));
        Assert.All(replies, r => r.AssertStatus(HttpStatusCode.Created));
        var product = await f.Db(db => db.Products.AsNoTracking().SingleAsync(p => p.Slug == slug));
        Assert.Equal(4, product.RatingCount);
        Assert.Equal(2.75m, product.RatingAvg);
    }

    [Fact]
    public async Task Sorting_and_paging_cover_every_published_review()
    {
        var (variant, slug) = await Product();
        var given = new[] { 3, 5, 1, 4 };
        foreach (var rating in given)
        {
            var (client, _, _, _) = await f.Buyer(variant);
            (await client.Post($"/api/v1/products/{slug}/reviews", Body(rating))).AssertStatus(HttpStatusCode.Created);
        }

        var anon = new Client(f);
        var newest = (await anon.Get($"/api/v1/products/{slug}/reviews?limit=48")).Items().Select(i => i.GetProperty("rating").GetInt32()).ToList();
        Assert.Equal(given.Reverse(), newest);
        var desc = (await anon.Get($"/api/v1/products/{slug}/reviews?sort=rating_desc&limit=48")).Items().Select(i => i.GetProperty("rating").GetInt32()).ToList();
        Assert.Equal([5, 4, 3, 1], desc);
        var asc = (await anon.Get($"/api/v1/products/{slug}/reviews?sort=rating_asc&limit=48")).Items().Select(i => i.GetProperty("rating").GetInt32()).ToList();
        Assert.Equal([1, 3, 4, 5], asc);

        foreach (var sort in new[] { "newest", "rating_desc", "rating_asc" })
        {
            var all = (await anon.Get($"/api/v1/products/{slug}/reviews?sort={sort}&limit=48")).Ids();
            Assert.Equal(all, await anon.WalkIds($"/api/v1/products/{slug}/reviews?sort={sort}", 1));
        }

        var first = await anon.Get($"/api/v1/products/{slug}/reviews?sort=newest&limit=1");
        (await anon.Get($"/api/v1/products/{slug}/reviews?sort=rating_asc&limit=1&cursor={Uri.EscapeDataString(first.Next()!)}"))
            .AssertProblem(HttpStatusCode.BadRequest, "validation_failed");
        (await anon.Get($"/api/v1/products/{slug}/reviews?sort=best")).AssertProblem(HttpStatusCode.BadRequest, "validation_failed");
    }

    [Fact]
    public async Task Hidden_reviews_are_not_listed_or_counted()
    {
        var (variant, slug) = await Product();
        var (client, _, _, _) = await f.Buyer(variant);
        var created = await client.Post($"/api/v1/products/{slug}/reviews", Body(2));
        var reviewId = created["id"].GetGuid();
        await f.Db(db => db.Reviews.Where(r => r.Id == reviewId).ExecuteUpdateAsync(s => s.SetProperty(r => r.Status, "hidden")));
        var list = await new Client(f).Get($"/api/v1/products/{slug}/reviews");
        Assert.Empty(list.Items());
        Assert.Equal(0, list["summary"].GetProperty("count").GetInt32());
        Assert.NotNull(created);
    }
}
