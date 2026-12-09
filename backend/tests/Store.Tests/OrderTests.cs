using System.Net;
using System.Text.Json;

namespace Store.Tests;

[Collection("api")]
public sealed class OrderTests(ApiFactory f)
{
    [Fact]
    public async Task Owner_reads_the_order_without_a_token()
    {
        var v = await f.NewVariant(5, priceCents: 7000);
        var (client, _, _) = await Kit.SignedIn(f);
        var (_, placed) = await f.PlaceOrder(v, 2, client);
        var detail = await client.Get($"/api/v1/orders/{placed["number"].GetString()}");
        detail.AssertStatus(HttpStatusCode.OK);
        Assert.Equal("pending_payment", detail["status"].GetString());
        Assert.Equal(2, detail["itemCount"].GetInt32());
        Assert.Equal(14000, detail["subtotalCents"].GetInt32());
        Assert.Equal(1200, detail["shippingCents"].GetInt32());
        Assert.Equal(0, detail["taxCents"].GetInt32());
        Assert.Equal(15200, detail["totalCents"].GetInt32());
        Assert.Equal("buyer@test.local", detail["email"].GetString());
        Assert.Equal("standard", detail["shippingMethod"].GetString());
        Assert.Equal("Austin", detail["shippingAddress"].GetProperty("city").GetString());
        var item = detail["items"][0];
        Assert.Equal(2, item.GetProperty("quantity").GetInt32());
        Assert.Equal(14000, item.GetProperty("lineTotalCents").GetInt32());
        Assert.NotEqual(JsonValueKind.Null, detail["reservationExpiresAt"].ValueKind);
        Assert.Equal(JsonValueKind.Null, detail["paidAt"].ValueKind);
        Assert.Equal("pending_payment", detail["events"][0].GetProperty("status").GetString());
    }

    [Fact]
    public async Task Guest_reads_with_the_access_token_only()
    {
        var v = await f.NewVariant(5);
        var (_, placed) = await f.PlaceOrder(v, 1);
        var number = placed["number"].GetString();
        var token = placed["accessToken"].GetString();
        var stranger = new Client(f);

        (await stranger.Get($"/api/v1/orders/{number}?t={Uri.EscapeDataString(token!)}")).AssertStatus(HttpStatusCode.OK);
        (await stranger.Get($"/api/v1/orders/{number}")).AssertProblem(HttpStatusCode.NotFound, "not_found");
        (await stranger.Get($"/api/v1/orders/{number}?t=wrong")).AssertProblem(HttpStatusCode.NotFound, "not_found");
        (await stranger.Get($"/api/v1/orders/{number}?t=")).AssertProblem(HttpStatusCode.NotFound, "not_found");
    }

    [Fact]
    public async Task Token_of_another_order_does_not_open_this_one()
    {
        var v = await f.NewVariant(5);
        var (_, a) = await f.PlaceOrder(v, 1);
        var (_, b) = await f.PlaceOrder(v, 1);
        var reply = await new Client(f).Get($"/api/v1/orders/{a["number"].GetString()}?t={Uri.EscapeDataString(b["accessToken"].GetString()!)}");
        reply.AssertProblem(HttpStatusCode.NotFound, "not_found");
    }

    [Fact]
    public async Task Another_signed_in_user_cannot_read_my_order()
    {
        var v = await f.NewVariant(5);
        var (mine, _, _) = await Kit.SignedIn(f);
        var (_, placed) = await f.PlaceOrder(v, 1, mine);
        var (other, _, _) = await Kit.SignedIn(f);
        (await other.Get($"/api/v1/orders/{placed["number"].GetString()}")).AssertProblem(HttpStatusCode.NotFound, "not_found");
    }

    [Fact]
    public async Task Unknown_number_is_not_found()
    {
        (await new Client(f).Get("/api/v1/orders/VR-000000")).AssertProblem(HttpStatusCode.NotFound, "not_found");
    }

    [Fact]
    public async Task List_is_newest_first_paged_and_scoped_to_the_user()
    {
        var (client, _, _) = await Kit.SignedIn(f);
        var numbers = new List<string>();
        for (var i = 0; i < 3; i++)
        {
            var v = await f.NewVariant(5);
            var (_, placed) = await f.PlaceOrder(v, 1, client);
            numbers.Add(placed["number"].GetString()!);
            (await client.PayFake(placed.Body)).AssertStatus(HttpStatusCode.OK);
        }

        var (outsider, _, _) = await Kit.SignedIn(f);
        var empty = await outsider.Get("/api/v1/orders");
        Assert.Empty(empty["items"].EnumerateArray());
        Assert.Equal(JsonValueKind.Null, empty["nextCursor"].ValueKind);

        var seen = new List<string>();
        string? cursor = null;
        var pages = 0;
        do
        {
            var page = await client.Get("/api/v1/orders?limit=2" + (cursor is null ? string.Empty : "&cursor=" + Uri.EscapeDataString(cursor)));
            page.AssertStatus(HttpStatusCode.OK);
            seen.AddRange(page["items"].EnumerateArray().Select(i => i.GetProperty("number").GetString()!));
            Assert.All(page["items"].EnumerateArray(), i => Assert.Equal("paid", i.GetProperty("status").GetString()));
            cursor = page["nextCursor"].ValueKind == JsonValueKind.Null ? null : page["nextCursor"].GetString();
            pages++;
        }
        while (cursor is not null && pages < 10);

        Assert.Equal(2, pages);
        Assert.Equal(Enumerable.Reverse(numbers).ToArray(), seen.ToArray());
    }
}
