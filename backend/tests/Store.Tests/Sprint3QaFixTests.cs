using System.Diagnostics;
using System.Net;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Store.Api.Data.Seed;
using Store.Api.Domain;
using Store.Api.Infrastructure.Email;

namespace Store.Tests;

/// <summary>Sprint 3 Wave 2 fix round 1: one regression test per backend QA finding.</summary>
[Collection("api")]
public sealed class Sprint3QaFixTests(ApiFactory f)
{
    private static object Address(int line1Length, int? line2Length = null) => new
    {
        fullName = "Ada Lovelace", line1 = new string('a', line1Length), line2 = line2Length is { } n ? new string('b', n) : null,
        city = "Austin", region = "TX", postalCode = "78701", country = "us",
    };

    private async Task<JsonElement> OutboxPayload(string to, string template) =>
        await f.Db(async db =>
        {
            var row = await db.EmailOutbox.AsNoTracking().Where(e => e.ToEmail == to && e.Template == template).OrderByDescending(e => e.CreatedAt).FirstAsync();
            return JsonDocument.Parse(row.Payload).RootElement.Clone();
        });

    private async Task<string> AuditSummary(string action, string entityId) =>
        await f.Db(db => db.AuditLog.AsNoTracking().Where(a => a.Action == action && a.EntityId == entityId).OrderByDescending(a => a.CreatedAt).Select(a => a.Summary).FirstAsync());


    [Fact]
    public async Task Too_long_text_says_so_and_only_empty_text_says_required()
    {
        var (client, _, _) = await Kit.SignedIn(f);
        var tooLong = await client.Post("/api/v1/account/addresses", Address(161));
        tooLong.AssertProblem(HttpStatusCode.BadRequest, "validation_failed");
        var messages = tooLong["errors"].EnumerateArray().Select(e => e.GetProperty("message").GetString()).ToList();
        Assert.Contains("must be 160 characters or fewer", messages);
        Assert.DoesNotContain(messages, m => m!.Contains("is required", StringComparison.Ordinal));

        var empty = await client.Post("/api/v1/account/addresses", Address(0));
        empty.AssertProblem(HttpStatusCode.BadRequest, "validation_failed");
        Assert.Contains("is required", empty["errors"].EnumerateArray().Select(e => e.GetProperty("message").GetString()));
    }

    [Fact]
    public async Task Role_audit_changes_store_the_roles_as_before_and_after_arrays()
    {
        var admin = await f.Admin();
        var (_, email, user) = await Kit.SignedIn(f);
        var id = user.GetProperty("id").GetString()!;
        (await admin.Post("/api/v1/admin/team", new { email, role = "staff" })).AssertStatus(HttpStatusCode.OK);
        var raw = await f.Db(db => db.AuditLog.AsNoTracking().Where(a => a.Action == "role.grant" && a.EntityId == id).Select(a => a.Changes).FirstAsync());
        var roles = JsonDocument.Parse(raw!).RootElement.GetProperty("roles");
        Assert.Equal(JsonValueKind.Array, roles[0].ValueKind);
        Assert.Equal(["customer"], roles[0].EnumerateArray().Select(r => r.GetString()));
        Assert.Equal(["customer", "staff"], roles[1].EnumerateArray().Select(r => r.GetString()));
    }
    [Fact]
    public async Task P1_2_address_lines_up_to_160_characters_are_saved_and_longer_ones_are_a_400_never_a_500()
    {
        var (client, _, _) = await Kit.SignedIn(f);
        var created = await client.Post("/api/v1/account/addresses", Address(150, 160));
        created.AssertStatus(HttpStatusCode.Created);
        Assert.Equal(150, created["line1"].GetString()!.Length);
        Assert.Equal(160, created["line2"].GetString()!.Length);
        (await client.Post("/api/v1/account/addresses", Address(161))).AssertProblem(HttpStatusCode.BadRequest, "validation_failed");
        (await client.Post("/api/v1/account/addresses", Address(10, 161))).AssertProblem(HttpStatusCode.BadRequest, "validation_failed");
        (await client.Put($"/api/v1/account/addresses/{created["id"].GetGuid()}", Address(140))).AssertStatus(HttpStatusCode.OK);
    }

    [Fact]
    public async Task P1_3_a_refund_near_int_max_after_a_partial_refund_is_409_refund_exceeds()
    {
        var placed = await f.Delivered();
        var admin = await f.Admin();
        var url = $"/api/v1/admin/orders/{placed.OrderId}/refunds";
        (await admin.Post(url, new { amountCents = 500, reason = "Partial" }, Guid.NewGuid().ToString())).AssertStatus(HttpStatusCode.Created);
        (await admin.Post(url, new { amountCents = 2147483600, reason = "Huge" }, Guid.NewGuid().ToString())).AssertProblem(HttpStatusCode.Conflict, "refund_exceeds");
        (await admin.Post(url, new { amountCents = int.MaxValue, reason = "Huge" }, Guid.NewGuid().ToString())).AssertProblem(HttpStatusCode.Conflict, "refund_exceeds");
        Assert.Equal(500, (await admin.Get($"/api/v1/admin/orders/{placed.OrderId}"))["refundedCents"].GetInt32());
    }

    [Theory]
    [InlineData("30d", 30)]
    [InlineData("90d", 90)]
    [InlineData("12m", 12)]
    public async Task P1_6_analytics_previous_series_matches_the_length_and_is_ordered_and_zero_filled(string range, int length)
    {
        var admin = await f.Admin();
        var body = (await admin.Get($"/api/v1/admin/analytics?range={range}")).Body;
        var current = body.GetProperty("revenueSeries").Array();
        var previous = body.GetProperty("previousSeries").Array();
        Assert.Equal(length, current.Count);
        Assert.Equal(length, previous.Count);
        var dates = previous.Select(p => p.GetProperty("date").GetString()!).ToList();
        Assert.Equal(dates.Order(StringComparer.Ordinal), dates);
        Assert.True(string.CompareOrdinal(dates[^1], current[0].GetProperty("date").GetString()) < 0);
    }

    [Fact]
    public async Task P1_6_previous_series_carries_the_prior_period_revenue_in_its_bucket()
    {
        var placed = await f.Paid();
        var paidAt = DateTimeOffset.UtcNow.AddDays(-40);
        await f.Db(db => db.Orders.Where(o => o.Id == placed.OrderId).ExecuteUpdateAsync(s => s.SetProperty(o => o.PaidAt, paidAt)));
        var total = await f.Db(db => db.Orders.Where(o => o.Id == placed.OrderId).Select(o => o.TotalCents).FirstAsync());
        var admin = await f.Admin();
        var previous = (await admin.Get("/api/v1/admin/analytics?range=30d"))["previousSeries"].Array();
        var key = paidAt.UtcDateTime.ToString("yyyy-MM-dd");
        var point = Assert.Single(previous, p => p.GetProperty("date").GetString() == key);
        Assert.True(point.GetProperty("cents").GetInt64() >= total);
        Assert.True(point.GetProperty("orders").GetInt32() >= 1);
    }

    [Fact]
    public async Task P1_8_refund_email_hides_the_staff_reason_and_explains_where_the_money_goes()
    {
        var placed = await f.Delivered();
        var admin = await f.Admin();
        (await admin.Post($"/api/v1/admin/orders/{placed.OrderId}/refunds", new { amountCents = 13500, reason = "internal-fraud-note-xyz" }, Guid.NewGuid().ToString())).AssertStatus(HttpStatusCode.Created);
        var payload = await OutboxPayload(placed.CheckoutEmail, "refund_issued");
        Assert.False(payload.TryGetProperty("reason", out _));
        var mail = EmailTemplates.Render("refund_issued", payload, "http://localhost:8088");
        foreach (var part in new[] { mail.Html, mail.Text })
        {
            Assert.DoesNotContain("internal-fraud-note-xyz", part);
            Assert.DoesNotContain("Reason", part);
            Assert.Contains("$135.00", part);
            Assert.Contains(placed.Number, part);
            Assert.Contains("original payment", part);
            Assert.Contains("business days", part);
        }
    }

    [Fact]
    public async Task P2_email_confirm_checks_the_token_before_reporting_email_taken()
    {
        var (client, _, user) = await Kit.SignedIn(f);
        var (_, taken, _) = await Kit.SignedIn(f);
        var id = user.GetProperty("id").GetGuid();
        (await new Client(f).Post("/api/v1/account/email/confirm", new { userId = id, newEmail = taken, token = "garbage" })).AssertProblem(HttpStatusCode.BadRequest, "token_invalid");

        // A real token for a free address, replayed against a taken address, is also just invalid.
        var free = Kit.Email();
        (await client.Post("/api/v1/account/email", new { newEmail = free, currentPassword = Kit.Password })).AssertStatus(HttpStatusCode.Accepted);
        var token = (await OutboxPayload(free, "email_change_confirm")).GetProperty("token").GetString();
        (await new Client(f).Post("/api/v1/account/email/confirm", new { userId = id, newEmail = taken, token })).AssertProblem(HttpStatusCode.BadRequest, "token_invalid");
    }

    [Fact]
    public async Task P2_team_role_changes_refuse_a_soft_deleted_account()
    {
        var admin = await f.Admin();
        var (client, _, user) = await Kit.SignedIn(f);
        var id = user.GetProperty("id").GetGuid();
        (await client.Send(HttpMethod.Delete, "/api/v1/account", new { currentPassword = Kit.Password, confirm = "DELETE" })).AssertStatus(HttpStatusCode.NoContent);
        var anonymised = $"deleted+{id}@invalid.varno";
        (await admin.Post("/api/v1/admin/team", new { email = anonymised, role = "staff" })).AssertProblem(HttpStatusCode.NotFound, "not_found");
        Assert.DoesNotContain("staff", await f.Db(async db => await db.UserRoles.Where(r => r.UserId == id).Join(db.Roles, r => r.RoleId, r => r.Id, (_, r) => r.Name!).ToListAsync()));
    }

    [Fact]
    public async Task P2_shipment_events_after_delivered_are_409()
    {
        var placed = await f.Delivered();
        var admin = await f.Admin();
        (await admin.Post($"/api/v1/admin/orders/{placed.OrderId}/shipment/events", new { status = "in_transit" })).AssertProblem(HttpStatusCode.Conflict, "invalid_status_transition");
        (await admin.Post($"/api/v1/admin/orders/{placed.OrderId}/shipment/events", new { status = "delivered" })).AssertProblem(HttpStatusCode.Conflict, "invalid_status_transition");
    }

    [Theory]
    [InlineData("Ada\r\nLovelace")]
    [InlineData("Ada\tLovelace")]
    [InlineData("Ada\nBcc: x@y.z")]
    public async Task P2_display_name_rejects_control_characters_on_register_and_patch(string name)
    {
        var register = await new Client(f).Post("/api/v1/auth/register", new { email = Kit.Email(), password = Kit.Password, displayName = name });
        register.AssertProblem(HttpStatusCode.BadRequest, "validation_failed");
        var (client, _, _) = await Kit.SignedIn(f);
        (await client.Patch("/api/v1/account", new { displayName = name })).AssertProblem(HttpStatusCode.BadRequest, "validation_failed");
        (await client.Patch("/api/v1/account", new { displayName = "Ada Lovelace" })).AssertStatus(HttpStatusCode.OK);
    }

    [Fact]
    public async Task P2_admin_featured_returns_product_cards_with_status_and_rank_drafts_included()
    {
        var admin = await f.Admin();
        var draftVariant = await f.NewVariant(1, productStatus: ProductStatus.Draft);
        var draftId = (await f.Variant(draftVariant)).ProductId;
        var reply = await admin.Get("/api/v1/admin/merchandising/featured");
        reply.AssertStatus(HttpStatusCode.OK);
        Assert.Equal(JsonValueKind.Array, reply.Body.ValueKind);
        var items = reply.Body.Array();
        var draft = Assert.Single(items, i => i.GetProperty("id").GetGuid() == draftId);
        Assert.Equal("draft", draft.GetProperty("status").GetString());
        Assert.Equal(500, draft.GetProperty("featuredRank").GetInt32());
        Assert.All(items, i =>
        {
            foreach (var name in new[] { "slug", "name", "tagline", "kind", "category", "fromPriceCents", "compareAtCents", "image", "ratingAvg", "ratingCount", "inStock", "status", "featuredRank" })
            {
                Assert.True(i.TryGetProperty(name, out _), name);
            }
        });
        var ranks = items.Select(i => i.GetProperty("featuredRank").GetInt32()).ToList();
        Assert.Equal(ranks.Order(), ranks);
    }

    [Fact]
    public async Task P2_admin_return_detail_includes_the_order_id()
    {
        var placed = await f.Delivered();
        var made = await placed.RequestReturn();
        var admin = await f.Admin();
        var detail = await admin.Get($"/api/v1/admin/returns/{made["id"].GetGuid()}");
        Assert.Equal(placed.OrderId, detail["orderId"].GetGuid());
    }

    [Fact]
    public async Task P2_audit_summaries_read_in_plain_words()
    {
        var admin = await f.Admin();

        var placed = await f.Delivered();
        (await admin.Post($"/api/v1/admin/orders/{placed.OrderId}/refunds", new { amountCents = 20000, reason = "x" }, Guid.NewGuid().ToString()))
            .AssertStatus(HttpStatusCode.Created);
        Assert.Equal($"Refunded $200.00 on order {placed.Number}", await AuditSummary("refund.create", placed.OrderId.ToString()));

        var shipped = await f.Shipped();
        (await admin.Post($"/api/v1/admin/orders/{shipped.OrderId}/shipment/events", new { status = "in_transit" })).AssertStatus(HttpStatusCode.OK);
        Assert.Equal($"Shipment update on order {shipped.Number}: in transit", await AuditSummary("shipment.event", shipped.OrderId.ToString()));

        var paid = await f.Paid();
        (await admin.Post($"/api/v1/admin/orders/{paid.OrderId}/status", new { status = "fulfilled" })).AssertStatus(HttpStatusCode.OK);
        Assert.Equal($"Order {paid.Number} moved from paid to packed", await AuditSummary("order.status", paid.OrderId.ToString()));

        var (_, email, user) = await Kit.SignedIn(f);
        var id = user.GetProperty("id").GetString()!;
        (await admin.Post("/api/v1/admin/team", new { email, role = "staff" })).AssertStatus(HttpStatusCode.OK);
        Assert.Equal($"Granted staff to {email}", await AuditSummary("role.grant", id));
        (await admin.Delete($"/api/v1/admin/team/{id}")).AssertStatus(HttpStatusCode.NoContent);
        Assert.Equal($"Removed staff from {email}", await AuditSummary("role.revoke", id));
    }

    [Fact]
    public async Task P2_return_emails_say_the_new_state_in_the_subject()
    {
        var placed = await f.Delivered();
        var made = await placed.RequestReturn();
        var number = made["number"].GetString()!;
        var requested = EmailTemplates.Render("return_requested", await OutboxPayload(placed.CheckoutEmail, "return_requested"), "http://localhost:8088");
        Assert.Equal($"We have your return request {number}", requested.Subject);

        var admin = await f.Admin();
        (await admin.Post($"/api/v1/admin/returns/{made["id"].GetGuid()}/status", new { status = "approved" })).AssertStatus(HttpStatusCode.OK);
        var update = EmailTemplates.Render("return_update", await OutboxPayload(placed.CheckoutEmail, "return_update"), "http://localhost:8088");
        Assert.Equal($"Return {number} approved", update.Subject);
    }

    [Fact]
    public async Task Vesper_moonphase_copy_no_longer_promises_a_calendar_window_and_old_databases_are_fixed_once()
    {
        var current = await f.Db(db => db.Products.Where(p => p.Slug == "vesper-moonphase").Select(p => p.Description).SingleAsync());
        Assert.DoesNotContain("calendar window", current);

        const string legacy = "A moonphase complication with an aventurine-style night sky disc and a calendar window. Unhurried, a little romantic.";
        await f.Db(db => db.Products.Where(p => p.Slug == "vesper-moonphase").ExecuteUpdateAsync(s => s.SetProperty(p => p.Description, legacy)));
        await DatabaseSeeder.RunAsync(f.Services, f.Services.GetRequiredService<IConfiguration>());
        Assert.Equal(current, await f.Db(db => db.Products.Where(p => p.Slug == "vesper-moonphase").Select(p => p.Description).SingleAsync()));

        // An edited description is left alone.
        await f.Db(db => db.Products.Where(p => p.Slug == "vesper-moonphase").ExecuteUpdateAsync(s => s.SetProperty(p => p.Description, "Edited by staff.")));
        await DatabaseSeeder.RunAsync(f.Services, f.Services.GetRequiredService<IConfiguration>());
        Assert.Equal("Edited by staff.", await f.Db(db => db.Products.Where(p => p.Slug == "vesper-moonphase").Select(p => p.Description).SingleAsync()));
        await f.Db(db => db.Products.Where(p => p.Slug == "vesper-moonphase").ExecuteUpdateAsync(s => s.SetProperty(p => p.Description, current)));
    }

    [Fact]
    public async Task P2_users_cli_prints_nothing_but_its_own_output_on_stdout()
    {
        var dll = typeof(Program).Assembly.Location;
        var info = new ProcessStartInfo("dotnet", $"\"{dll}\" users list-staff")
        {
            RedirectStandardOutput = true, RedirectStandardError = true, UseShellExecute = false, WorkingDirectory = Path.GetDirectoryName(dll)!,
        };
        info.Environment["ConnectionStrings__Default"] = f.ConnectionString;
        info.Environment["ASPNETCORE_ENVIRONMENT"] = "E2E";
        info.Environment["Seed__DemoHistory"] = "false";
        info.Environment["Email__DispatcherEnabled"] = "false";
        info.Environment["Payments__Provider"] = "fake";
        info.Environment["Media__Root"] = f.MediaRoot;
        using var process = Process.Start(info)!;
        var stdout = await process.StandardOutput.ReadToEndAsync();
        await process.WaitForExitAsync();
        Assert.Equal(0, process.ExitCode);
        Assert.DoesNotContain(stdout.Split('\n'), l => l.TrimStart().StartsWith('{'));
        Assert.Contains("admin@test.local", stdout);
    }
}

public sealed class RefundCancellationTests(CancellingRefundFactory f) : IClassFixture<CancellingRefundFactory>
{
    [Fact]
    public async Task A_cancellation_during_the_gateway_call_releases_the_amount_and_marks_the_row_failed()
    {
        var placed = await f.Delivered();
        var admin = await f.Admin();
        try
        {
            await admin.Post($"/api/v1/admin/orders/{placed.OrderId}/refunds", new { amountCents = 4000, reason = "Test" }, Guid.NewGuid().ToString());
        }
        catch (OperationCanceledException)
        {
            // the cancellation may surface to the in-memory client; the database state is what matters
        }

        var rows = await f.Db(db => db.Refunds.Where(r => r.OrderId == placed.OrderId).Select(r => new { r.Status, r.AmountCents }).ToListAsync());
        Assert.Equal([("failed", 4000)], rows.Select(r => (r.Status, r.AmountCents)));
        Assert.Equal(0, await f.Db(db => db.Orders.Where(o => o.Id == placed.OrderId).Select(o => o.RefundedCents).SingleAsync()));
        Assert.Equal(0, await f.Emails("refund_issued", placed.CheckoutEmail));
    }
}

public sealed class CancellingRefundFactory : ApiFactory
{
    protected override void ConfigureWebHost(Microsoft.AspNetCore.Hosting.IWebHostBuilder builder)
    {
        base.ConfigureWebHost(builder);
        builder.ConfigureServices(services => services.AddScoped<Store.Api.Features.Payments.IPaymentGateway, CancellingGateway>());
    }

    private sealed class CancellingGateway : Store.Api.Features.Payments.IPaymentGateway
    {
        public string Provider => "fake";

        public string? PublishableKey => null;

        public Task<Store.Api.Features.Payments.PaymentInit> CreateAsync(Order order, CancellationToken ct) =>
            Task.FromResult(new Store.Api.Features.Payments.PaymentInit("fake", null, null, null));

        public Task<Store.Api.Features.Payments.RefundResult> RefundAsync(Order order, int amountCents, Guid refundId, CancellationToken ct) =>
            throw new OperationCanceledException("client went away");
    }
}
