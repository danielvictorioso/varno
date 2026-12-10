using System.Net;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Store.Api.Domain;

namespace Store.Tests;

/// <summary>Helpers for the Sprint 3 customer-care tests (shipments, returns, refunds, analytics).</summary>
public static class CareKit
{
    public const string StaffEmail = "staff@test.local";
    public const string StaffPassword = "test-staff-password";

    public static async Task<Client> Staff(this ApiFactory f)
    {
        var client = new Client(f);
        (await client.Post("/api/v1/auth/login", new { email = StaffEmail, password = StaffPassword })).AssertStatus(HttpStatusCode.OK);
        return client;
    }

    public sealed record Placed(Client Customer, Guid OrderId, string Number, Guid VariantId, string CheckoutEmail);

    /// <summary>A signed-in customer's paid order for <paramref name="quantity"/> units of a fresh 200.00 variant.</summary>
    public static async Task<Placed> Paid(this ApiFactory f, int quantity = 1, int stock = 10)
    {
        var v = await f.NewVariant(stock, 20000);
        var checkoutEmail = Kit.Email();
        var (client, orderId, number, _) = await f.Buyer(v, quantity, checkoutEmail);
        return new Placed(client, orderId, number, v, checkoutEmail);
    }

    public static async Task<Placed> Fulfilled(this ApiFactory f, int quantity = 1)
    {
        var placed = await f.Paid(quantity);
        (await (await f.Admin()).Post($"/api/v1/admin/orders/{placed.OrderId}/status", new { status = "fulfilled" })).AssertStatus(HttpStatusCode.OK);
        return placed;
    }

    public static async Task<Placed> Shipped(this ApiFactory f, int quantity = 1)
    {
        var placed = await f.Fulfilled(quantity);
        (await (await f.Admin()).Post($"/api/v1/admin/orders/{placed.OrderId}/shipment", new { carrier = "ups", trackingNumber = "1Z999AA10123456784" })).AssertStatus(HttpStatusCode.OK);
        return placed;
    }

    public static async Task<Placed> Delivered(this ApiFactory f, int quantity = 1)
    {
        var placed = await f.Shipped(quantity);
        (await (await f.Admin()).Post($"/api/v1/admin/orders/{placed.OrderId}/shipment/events", new { status = "delivered", location = "Austin, TX" })).AssertStatus(HttpStatusCode.OK);
        return placed;
    }

    public static async Task<Guid> FirstItemId(this Placed placed)
    {
        var order = await placed.Customer.Get($"/api/v1/orders/{placed.Number}");
        return order["items"][0].GetProperty("id").GetGuid();
    }

    public static async Task<Reply> RequestReturn(this Placed placed, int quantity = 1, string? key = null, string reason = "wrong_size")
    {
        var itemId = await placed.FirstItemId();
        return await placed.Customer.Post($"/api/v1/orders/{placed.Number}/returns",
            new { reason, note = "Does not fit", items = new[] { new { orderItemId = itemId, quantity } } }, key ?? Guid.NewGuid().ToString());
    }

    public static Task<int> Emails(this ApiFactory f, string template, string to) =>
        f.Db(db => db.EmailOutbox.CountAsync(e => e.Template == template && e.ToEmail == to));

    public static Task SetEventTime(this ApiFactory f, Guid orderId, string status, TimeSpan ago) =>
        f.Db(db => db.OrderEvents.Where(e => e.OrderId == orderId && e.Status == status)
            .ExecuteUpdateAsync(s => s.SetProperty(e => e.CreatedAt, DateTimeOffset.UtcNow - ago)));

    public static List<JsonElement> Array(this JsonElement e) => [.. e.EnumerateArray()];
}
