using System.Net;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Store.Api.Domain;

namespace Store.Tests;

[Collection("api")]
public sealed class AccountTests(ApiFactory f)
{
    private static object Address(string name = "Ada Lovelace", string? label = null, bool? isDefault = null) =>
        new { label, fullName = name, line1 = "1 Main St", city = "Austin", region = "TX", postalCode = "78701", country = "us", isDefaultShipping = isDefault };

    private async Task<JsonElement> OutboxPayload(string to, string template) =>
        await f.Db(async db =>
        {
            var row = await db.EmailOutbox.AsNoTracking().Where(e => e.ToEmail == to && e.Template == template).OrderByDescending(e => e.CreatedAt).FirstAsync();
            return JsonDocument.Parse(row.Payload).RootElement.Clone();
        });

    [Fact]
    public async Task Account_requires_a_session()
    {
        (await new Client(f).Get("/api/v1/account")).AssertProblem(HttpStatusCode.Unauthorized, "unauthorized");
        (await new Client(f).Get("/api/v1/account/addresses")).AssertProblem(HttpStatusCode.Unauthorized, "unauthorized");
    }

    [Fact]
    public async Task Profile_get_and_patch_roundtrip()
    {
        var (client, email, _) = await Kit.SignedIn(f);
        var profile = await client.Get("/api/v1/account");
        profile.AssertStatus(HttpStatusCode.OK);
        Assert.Equal(email, profile["email"].GetString());
        Assert.Equal(JsonValueKind.Null, profile["pendingEmail"].ValueKind);
        Assert.False(profile["preferences"].GetProperty("newsletter").GetBoolean());
        Assert.True(profile["preferences"].GetProperty("reviewReminders").GetBoolean());

        var patched = await client.Patch("/api/v1/account", new { displayName = "  Ada  ", preferences = new { newsletter = true } });
        patched.AssertStatus(HttpStatusCode.OK);
        Assert.Equal("Ada", patched["displayName"].GetString());
        Assert.True(patched["preferences"].GetProperty("newsletter").GetBoolean());
        Assert.True(patched["preferences"].GetProperty("reviewReminders").GetBoolean());

        (await client.Patch("/api/v1/account", new { displayName = new string('x', 81) })).AssertProblem(HttpStatusCode.BadRequest, "validation_failed");
        (await client.Patch("/api/v1/account", new { displayName = "" })).AssertProblem(HttpStatusCode.BadRequest, "validation_failed");
    }

    [Fact]
    public async Task Email_change_needs_the_password_and_a_free_address()
    {
        var (client, email, _) = await Kit.SignedIn(f);
        var (_, taken, _) = await Kit.SignedIn(f);
        (await client.Post("/api/v1/account/email", new { newEmail = Kit.Email(), currentPassword = "wrong-password-1" })).AssertProblem(HttpStatusCode.Forbidden, "reauth_failed");
        (await client.Post("/api/v1/account/email", new { newEmail = taken, currentPassword = Kit.Password })).AssertProblem(HttpStatusCode.Conflict, "email_taken");
        (await client.Post("/api/v1/account/email", new { newEmail = "nope", currentPassword = Kit.Password })).AssertProblem(HttpStatusCode.BadRequest, "validation_failed");
        (await client.Post("/api/v1/account/email", new { newEmail = email, currentPassword = Kit.Password })).AssertProblem(HttpStatusCode.BadRequest, "validation_failed");
    }

    [Fact]
    public async Task Email_change_confirm_flow_switches_the_address_and_ends_other_sessions()
    {
        var (client, email, user) = await Kit.SignedIn(f);
        var other = new Client(f);
        (await other.Post("/api/v1/auth/login", new { email, password = Kit.Password })).AssertStatus(HttpStatusCode.OK);

        var newEmail = Kit.Email();
        var requested = await client.Post("/api/v1/account/email", new { newEmail, currentPassword = Kit.Password });
        requested.AssertStatus(HttpStatusCode.Accepted);
        Assert.Equal(newEmail, requested["pendingEmail"].GetString());
        Assert.Equal(email, requested["email"].GetString());

        var confirm = await OutboxPayload(newEmail, "email_change_confirm");
        await OutboxPayload(email, "email_change_notice");
        var body = new { userId = confirm.GetProperty("userId").GetGuid(), newEmail, token = confirm.GetProperty("token").GetString() };

        (await new Client(f).Post("/api/v1/account/email/confirm", new { body.userId, body.newEmail, token = "garbage" })).AssertProblem(HttpStatusCode.BadRequest, "token_invalid");
        (await new Client(f).Post("/api/v1/account/email/confirm", new { body.userId, newEmail = Kit.Email(), body.token })).AssertProblem(HttpStatusCode.BadRequest, "token_invalid");

        var confirmed = await client.Post("/api/v1/account/email/confirm", body);
        confirmed.AssertStatus(HttpStatusCode.OK);
        Assert.Equal(newEmail, confirmed["email"].GetString());
        Assert.Equal(user.GetProperty("id").GetGuid(), confirmed["id"].GetGuid());

        // this session was signed in again, the other one ended, and the token is single use
        (await client.Get("/api/v1/account")).AssertStatus(HttpStatusCode.OK);
        (await other.Get("/api/v1/account")).AssertProblem(HttpStatusCode.Unauthorized, "unauthorized");
        (await new Client(f).Post("/api/v1/account/email/confirm", body)).AssertProblem(HttpStatusCode.BadRequest, "token_invalid");
        (await new Client(f).Post("/api/v1/auth/login", new { email = newEmail, password = Kit.Password })).AssertStatus(HttpStatusCode.OK);
        (await new Client(f).Post("/api/v1/auth/login", new { email, password = Kit.Password })).AssertProblem(HttpStatusCode.Unauthorized, "invalid_credentials");
        Assert.Equal(JsonValueKind.Null, (await client.Get("/api/v1/account"))["pendingEmail"].ValueKind);
    }

    [Fact]
    public async Task Password_change_signs_out_other_sessions_and_sends_a_notice()
    {
        var (client, email, _) = await Kit.SignedIn(f);
        var other = new Client(f);
        (await other.Post("/api/v1/auth/login", new { email, password = Kit.Password })).AssertStatus(HttpStatusCode.OK);

        (await client.Post("/api/v1/account/password", new { currentPassword = "wrong-password-1", newPassword = "Brand-new-pass-7" })).AssertProblem(HttpStatusCode.Forbidden, "reauth_failed");
        (await client.Post("/api/v1/account/password", new { currentPassword = Kit.Password, newPassword = "short" })).AssertProblem(HttpStatusCode.BadRequest, "validation_failed");

        (await client.Post("/api/v1/account/password", new { currentPassword = Kit.Password, newPassword = "Brand-new-pass-7" })).AssertStatus(HttpStatusCode.NoContent);
        (await client.Get("/api/v1/account")).AssertStatus(HttpStatusCode.OK);
        (await other.Get("/api/v1/account")).AssertProblem(HttpStatusCode.Unauthorized, "unauthorized");
        await OutboxPayload(email, "password_changed");
        (await new Client(f).Post("/api/v1/auth/login", new { email, password = "Brand-new-pass-7" })).AssertStatus(HttpStatusCode.OK);
        (await new Client(f).Post("/api/v1/auth/login", new { email, password = Kit.Password })).AssertProblem(HttpStatusCode.Unauthorized, "invalid_credentials");
    }

    [Fact]
    public async Task Wrong_current_password_counts_toward_lockout()
    {
        var (client, email, _) = await Kit.SignedIn(f);
        for (var i = 0; i < 4; i++)
        {
            (await client.Post("/api/v1/account/sessions/revoke", new { currentPassword = "wrong-password-1" })).AssertProblem(HttpStatusCode.Forbidden, "reauth_failed");
        }

        (await client.Post("/api/v1/account/sessions/revoke", new { currentPassword = "wrong-password-1" })).AssertProblem(HttpStatusCode.Locked, "account_locked");

        (await new Client(f).Post("/api/v1/auth/login", new { email, password = Kit.Password })).AssertProblem(HttpStatusCode.Locked, "account_locked");
    }

    [Fact]
    public async Task Revoking_sessions_makes_every_client_unauthorized_on_its_next_request()
    {
        var (client, email, _) = await Kit.SignedIn(f);
        var second = new Client(f);
        (await second.Post("/api/v1/auth/login", new { email, password = Kit.Password })).AssertStatus(HttpStatusCode.OK);
        (await second.Get("/api/v1/account")).AssertStatus(HttpStatusCode.OK);

        (await client.Post("/api/v1/account/sessions/revoke", new { currentPassword = "wrong-password-1" })).AssertProblem(HttpStatusCode.Forbidden, "reauth_failed");
        (await second.Get("/api/v1/account")).AssertStatus(HttpStatusCode.OK);

        (await client.Post("/api/v1/account/sessions/revoke", new { currentPassword = Kit.Password })).AssertStatus(HttpStatusCode.NoContent);
        (await second.Get("/api/v1/account")).AssertProblem(HttpStatusCode.Unauthorized, "unauthorized");
        (await client.Get("/api/v1/account")).AssertProblem(HttpStatusCode.Unauthorized, "unauthorized");
        (await new Client(f).Post("/api/v1/auth/login", new { email, password = Kit.Password })).AssertStatus(HttpStatusCode.OK);
    }

    [Fact]
    public async Task Delete_account_soft_deletes_anonymises_and_blocks_sign_in()
    {
        var (client, email, user) = await Kit.SignedIn(f);
        var id = user.GetProperty("id").GetGuid();
        (await client.Post("/api/v1/account/addresses", Address())).AssertStatus(HttpStatusCode.Created);
        var variant = await f.NewVariant(5);
        var productId = (await f.Variant(variant)).ProductId;
        await f.Db(async db =>
        {
            db.Reviews.Add(new Review { ProductId = productId, UserId = id, Rating = 5, Title = "Lovely", Body = "Really lovely watch." });
            db.WishlistItems.Add(new WishlistItem { UserId = id, ProductId = productId });
            await db.SaveChangesAsync();
        });
        var slug = await f.Db(db => db.Products.Where(p => p.Id == productId).Select(p => p.Slug).FirstAsync());

        (await client.Send(HttpMethod.Delete, "/api/v1/account", new { currentPassword = "wrong-password-1", confirm = "DELETE" })).AssertProblem(HttpStatusCode.Forbidden, "reauth_failed");
        (await client.Send(HttpMethod.Delete, "/api/v1/account", new { currentPassword = Kit.Password, confirm = "delete" })).AssertProblem(HttpStatusCode.BadRequest, "validation_failed");
        (await client.Send(HttpMethod.Delete, "/api/v1/account", new { currentPassword = Kit.Password, confirm = "DELETE" })).AssertStatus(HttpStatusCode.NoContent);

        (await client.Get("/api/v1/account")).AssertProblem(HttpStatusCode.Unauthorized, "unauthorized");
        (await new Client(f).Post("/api/v1/auth/login", new { email, password = Kit.Password })).AssertProblem(HttpStatusCode.Unauthorized, "invalid_credentials");
        (await new Client(f).Post("/api/v1/auth/login", new { email = $"deleted+{id}@invalid.varno", password = Kit.Password })).AssertProblem(HttpStatusCode.Unauthorized, "invalid_credentials");

        var row = await f.Db(db => db.Users.AsNoTracking().FirstAsync(u => u.Id == id));
        Assert.NotNull(row.DeletedAt);
        Assert.Equal($"deleted+{id}@invalid.varno", row.Email);
        Assert.Equal("Former customer", row.DisplayName);
        Assert.Null(row.PasswordHash);
        Assert.Equal(0, await f.Db(db => db.Addresses.CountAsync(a => a.UserId == id)));
        Assert.Equal(0, await f.Db(db => db.WishlistItems.CountAsync(w => w.UserId == id)));
        Assert.Equal(1, await f.Db(db => db.Reviews.CountAsync(r => r.UserId == id)));
        await OutboxPayload(email, "account_deleted");

        var reviews = await new Client(f).Get($"/api/v1/products/{slug}/reviews");
        reviews.AssertStatus(HttpStatusCode.OK);
        Assert.Equal("Former customer", reviews["items"][0].GetProperty("authorName").GetString());
        // the freed address can be registered again
        (await new Client(f).Post("/api/v1/auth/register", new { email, password = Kit.Password, displayName = "Again" })).AssertStatus(HttpStatusCode.Created);
    }

    [Fact]
    public async Task The_only_admin_cannot_delete_the_account()
    {
        var admin = new Client(f);
        (await admin.Post("/api/v1/auth/login", new { email = "admin@test.local", password = "test-admin-password" })).AssertStatus(HttpStatusCode.OK);
        (await admin.Send(HttpMethod.Delete, "/api/v1/account", new { currentPassword = "test-admin-password", confirm = "DELETE" })).AssertProblem(HttpStatusCode.Conflict, "last_admin");
    }

    [Fact]
    public async Task First_address_is_default_and_the_default_is_unique()
    {
        var (client, _, _) = await Kit.SignedIn(f);
        var first = await client.Post("/api/v1/account/addresses", Address("First", "Home"));
        first.AssertStatus(HttpStatusCode.Created);
        Assert.True(first["isDefaultShipping"].GetBoolean());
        Assert.Equal("US", first["country"].GetString());

        var second = await client.Post("/api/v1/account/addresses", Address("Second"));
        Assert.False(second["isDefaultShipping"].GetBoolean());

        var third = await client.Post("/api/v1/account/addresses", Address("Third", isDefault: true));
        Assert.True(third["isDefaultShipping"].GetBoolean());

        var list = await client.Get("/api/v1/account/addresses");
        list.AssertStatus(HttpStatusCode.OK);
        var items = list.Body.EnumerateArray().ToList();
        Assert.Equal(3, items.Count);
        Assert.Equal("Third", items[0].GetProperty("fullName").GetString());
        Assert.Equal(1, items.Count(a => a.GetProperty("isDefaultShipping").GetBoolean()));

        var promoted = await client.Put($"/api/v1/account/addresses/{second["id"].GetGuid()}", Address("Second edited", isDefault: true));
        promoted.AssertStatus(HttpStatusCode.OK);
        Assert.Equal("Second edited", promoted["fullName"].GetString());
        Assert.True(promoted["isDefaultShipping"].GetBoolean());
        var after = (await client.Get("/api/v1/account/addresses")).Body.EnumerateArray().ToList();
        Assert.Equal(1, after.Count(a => a.GetProperty("isDefaultShipping").GetBoolean()));
        Assert.Equal(second["id"].GetGuid(), after[0].GetProperty("id").GetGuid());

        (await client.Post("/api/v1/account/addresses", new { fullName = "", line1 = "x" })).AssertProblem(HttpStatusCode.BadRequest, "validation_failed");
        (await client.Put($"/api/v1/account/addresses/{Guid.NewGuid()}", Address())).AssertProblem(HttpStatusCode.NotFound, "not_found");
    }

    [Fact]
    public async Task Deleting_the_default_promotes_the_newest_remaining()
    {
        var (client, _, _) = await Kit.SignedIn(f);
        var a = await client.Post("/api/v1/account/addresses", Address("A"));
        var b = await client.Post("/api/v1/account/addresses", Address("B"));
        var c = await client.Post("/api/v1/account/addresses", Address("C"));
        (await client.Delete($"/api/v1/account/addresses/{a["id"].GetGuid()}")).AssertStatus(HttpStatusCode.NoContent);
        var list = (await client.Get("/api/v1/account/addresses")).Body.EnumerateArray().ToList();
        Assert.Equal(2, list.Count);
        Assert.Equal(c["id"].GetGuid(), list[0].GetProperty("id").GetGuid());
        Assert.True(list[0].GetProperty("isDefaultShipping").GetBoolean());
        Assert.False(list[1].GetProperty("isDefaultShipping").GetBoolean());
        (await client.Delete($"/api/v1/account/addresses/{a["id"].GetGuid()}")).AssertProblem(HttpStatusCode.NotFound, "not_found");
        Assert.Equal(b["id"].GetGuid(), list[1].GetProperty("id").GetGuid());
    }

    [Fact]
    public async Task Address_book_is_capped_at_ten_and_private_to_the_owner()
    {
        var (client, _, _) = await Kit.SignedIn(f);
        Guid firstId = default;
        for (var i = 0; i < 10; i++)
        {
            var created = await client.Post("/api/v1/account/addresses", Address($"Person {i}"));
            created.AssertStatus(HttpStatusCode.Created);
            firstId = i == 0 ? created["id"].GetGuid() : firstId;
        }

        (await client.Post("/api/v1/account/addresses", Address("Eleventh"))).AssertProblem((HttpStatusCode)422, "address_limit");

        var (stranger, _, _) = await Kit.SignedIn(f);
        (await stranger.Put($"/api/v1/account/addresses/{firstId}", Address())).AssertProblem(HttpStatusCode.NotFound, "not_found");
        (await stranger.Delete($"/api/v1/account/addresses/{firstId}")).AssertProblem(HttpStatusCode.NotFound, "not_found");
        Assert.Empty((await stranger.Get("/api/v1/account/addresses")).Body.EnumerateArray());
    }

    [Fact]
    public void Guest_order_email_links_use_the_t_query_parameter()
    {
        var payload = JsonDocument.Parse("""{"number":"VR-100001","accessToken":"abc_DEF-123","totalCents":1000,"items":[]}""").RootElement;
        var mail = Store.Api.Infrastructure.Email.EmailTemplates.Render(Store.Api.Infrastructure.Email.EmailTemplateNames.OrderPlaced, payload, "http://localhost:8088");
        Assert.Contains("/orders/VR-100001?t=abc_DEF-123", mail.Text, StringComparison.Ordinal);
        Assert.DoesNotContain("?token=", mail.Html, StringComparison.Ordinal);
    }
}
