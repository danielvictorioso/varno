using System.Net;

namespace Store.Tests;

[Collection("api")]
public sealed class AuthTests(ApiFactory f)
{
    [Fact]
    public async Task Register_signs_in_and_me_returns_the_user()
    {
        var (client, email, user) = await Kit.SignedIn(f);
        Assert.Equal(email, user.GetProperty("email").GetString());
        Assert.Equal("Test User", user.GetProperty("displayName").GetString());
        Assert.Equal(["customer"], user.GetProperty("roles").EnumerateArray().Select(r => r.GetString()!).ToArray());
        var me = await client.Get("/api/v1/auth/me");
        me.AssertStatus(HttpStatusCode.OK);
        Assert.Equal(email, me["email"].GetString());
    }

    [Fact]
    public async Task Me_without_session_is_unauthorized()
    {
        (await new Client(f).Get("/api/v1/auth/me")).AssertProblem(HttpStatusCode.Unauthorized, "unauthorized");
    }

    [Theory]
    [InlineData("short1A!")]
    [InlineData("aaaaaaaaaaaaaaaa")]
    [InlineData("1234567890123")]
    public async Task Weak_passwords_are_rejected_with_a_field_error(string password)
    {
        var reply = await new Client(f).Post("/api/v1/auth/register", new { email = Kit.Email(), password, displayName = "X" });
        reply.AssertProblem(HttpStatusCode.BadRequest, "validation_failed");
        Assert.Contains(reply["errors"].EnumerateArray(), e => e.GetProperty("field").GetString() == "password");
    }

    [Fact]
    public async Task Twelve_characters_with_two_classes_is_accepted_and_128_is_the_ceiling()
    {
        var ok = await new Client(f).Post("/api/v1/auth/register", new { email = Kit.Email(), password = "abcdefghijk1", displayName = "X" });
        ok.AssertStatus(HttpStatusCode.Created);
        var tooLong = await new Client(f).Post("/api/v1/auth/register", new { email = Kit.Email(), password = new string('a', 128) + "1", displayName = "X" });
        tooLong.AssertProblem(HttpStatusCode.BadRequest, "validation_failed");
    }

    [Fact]
    public async Task Invalid_email_and_empty_display_name_list_every_field()
    {
        var reply = await new Client(f).Post("/api/v1/auth/register", new { email = "nope", password = Kit.Password, displayName = " " });
        reply.AssertProblem(HttpStatusCode.BadRequest, "validation_failed");
        var fields = reply["errors"].EnumerateArray().Select(e => e.GetProperty("field").GetString()).ToList();
        Assert.Contains("email", fields);
        Assert.Contains("displayName", fields);
    }

    [Fact]
    public async Task Duplicate_email_is_email_taken()
    {
        var (_, email, _) = await Kit.SignedIn(f);
        var again = await new Client(f).Post("/api/v1/auth/register", new { email = email.ToUpperInvariant(), password = Kit.Password, displayName = "Dup" });
        again.AssertProblem(HttpStatusCode.Conflict, "email_taken");
    }

    [Fact]
    public async Task Login_logout_cycle()
    {
        var (_, email, _) = await Kit.SignedIn(f);
        var client = new Client(f);
        var login = await client.Post("/api/v1/auth/login", new { email, password = Kit.Password });
        login.AssertStatus(HttpStatusCode.OK);
        (await client.Get("/api/v1/auth/me")).AssertStatus(HttpStatusCode.OK);
        (await client.Post("/api/v1/auth/logout")).AssertStatus(HttpStatusCode.NoContent);
        (await client.Get("/api/v1/auth/me")).AssertProblem(HttpStatusCode.Unauthorized, "unauthorized");
    }

    [Fact]
    public async Task Logout_without_session_is_unauthorized()
    {
        (await new Client(f).Post("/api/v1/auth/logout")).AssertProblem(HttpStatusCode.Unauthorized, "unauthorized");
    }

    [Fact]
    public async Task Wrong_password_and_unknown_email_look_identical()
    {
        var (_, email, _) = await Kit.SignedIn(f);
        var wrongPassword = await new Client(f).Post("/api/v1/auth/login", new { email, password = "Wrong-password-1" });
        var wrongEmail = await new Client(f).Post("/api/v1/auth/login", new { email = Kit.Email(), password = "Wrong-password-1" });
        wrongPassword.AssertProblem(HttpStatusCode.Unauthorized, "invalid_credentials");
        wrongEmail.AssertProblem(HttpStatusCode.Unauthorized, "invalid_credentials");
        Assert.Equal(wrongPassword["detail"].GetString(), wrongEmail["detail"].GetString());
    }

    [Fact]
    public async Task Five_failures_lock_the_account_for_the_correct_password_too()
    {
        var (_, email, _) = await Kit.SignedIn(f);
        var client = new Client(f);
        for (var i = 0; i < 4; i++)
        {
            (await client.Post("/api/v1/auth/login", new { email, password = "Wrong-password-1" })).AssertProblem(HttpStatusCode.Unauthorized, "invalid_credentials");
        }

        (await client.Post("/api/v1/auth/login", new { email, password = "Wrong-password-1" })).AssertProblem((HttpStatusCode)423, "account_locked");
        (await client.Post("/api/v1/auth/login", new { email, password = Kit.Password })).AssertProblem((HttpStatusCode)423, "account_locked");
    }

    [Fact]
    public async Task Seeded_customer_and_admin_can_sign_in_with_their_roles()
    {
        var admin = await new Client(f).Post("/api/v1/auth/login", new { email = "admin@test.local", password = "test-admin-password" });
        admin.AssertStatus(HttpStatusCode.OK);
        Assert.Contains(admin["roles"].EnumerateArray(), r => r.GetString() == "admin");
        var customer = await new Client(f).Post("/api/v1/auth/login", new { email = "customer@test.local", password = "test-customer-password" });
        customer.AssertStatus(HttpStatusCode.OK);
        Assert.Equal("customer", customer["roles"][0].GetString());
    }

    [Fact]
    public async Task Login_merges_the_guest_cart_summing_and_capping_quantities()
    {
        var a = await f.NewVariant(50);
        var b = await f.NewVariant(50);
        var (member, email, _) = await Kit.SignedIn(f);
        await member.AddToCart(a, 8);

        var guest = new Client(f);
        await guest.AddToCart(a, 5);
        await guest.AddToCart(b, 2);
        var guestCartId = (await guest.Get("/api/v1/cart"))["id"].GetGuid();

        (await guest.Post("/api/v1/auth/login", new { email, password = Kit.Password })).AssertStatus(HttpStatusCode.OK);
        var cart = await guest.Get("/api/v1/cart");
        var lines = cart["lines"].EnumerateArray().ToDictionary(l => l.GetProperty("variantId").GetGuid(), l => l.GetProperty("quantity").GetInt32());
        Assert.Equal(10, lines[a]);
        Assert.Equal(2, lines[b]);
        Assert.NotEqual(guestCartId, cart["id"].GetGuid());

        var status = await f.Db(db => Task.FromResult(db.Carts.Single(c => c.Id == guestCartId).Status));
        Assert.Equal("merged", status);
    }

    [Fact]
    public async Task Register_carries_the_guest_cart_into_the_new_account()
    {
        var v = await f.NewVariant(50);
        var guest = new Client(f);
        await guest.AddToCart(v, 3);
        (await guest.Post("/api/v1/auth/register", new { email = Kit.Email(), password = Kit.Password, displayName = "New" })).AssertStatus(HttpStatusCode.Created);
        var cart = await guest.Get("/api/v1/cart");
        Assert.Equal(3, cart["itemCount"].GetInt32());
    }

    [Fact]
    public async Task Logout_leaves_a_fresh_empty_guest_cart()
    {
        var v = await f.NewVariant(50);
        var (client, _, _) = await Kit.SignedIn(f);
        await client.AddToCart(v, 2);
        await client.Post("/api/v1/auth/logout");
        var cart = await client.Get("/api/v1/cart");
        Assert.Equal(0, cart["itemCount"].GetInt32());
    }

    [Fact]
    public void Password_policy_boundaries()
    {
        Assert.NotNull(Store.Api.Features.Auth.PasswordPolicy.Check("Abcdefghi1"));
        Assert.NotNull(Store.Api.Features.Auth.PasswordPolicy.Check(new string('a', 12)));
        Assert.Null(Store.Api.Features.Auth.PasswordPolicy.Check("Abcdefghijk1"));
        Assert.NotNull(Store.Api.Features.Auth.PasswordPolicy.Check("ABCDEFGHIJKLMNOP"));
        Assert.Null(Store.Api.Features.Auth.PasswordPolicy.Check(new string('a', 127) + "!"));
        Assert.NotNull(Store.Api.Features.Auth.PasswordPolicy.Check(new string('a', 127) + "!!"));
    }
}
