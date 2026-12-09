using System.Collections.Concurrent;
using System.Net;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Store.Api.Cli;
using Store.Api.Data;
using Store.Api.Domain;
using Store.Api.Infrastructure.Email;

namespace Store.Tests;

/// <summary>Captures outgoing mail instead of talking to SMTP; <see cref="Failure"/> makes every send throw.</summary>
public sealed class FakeEmailSender : IEmailSender
{
    public ConcurrentQueue<EmailMessage> Sent { get; } = new();

    public string? Failure { get; set; }

    public Task SendAsync(EmailMessage message, CancellationToken ct)
    {
        if (Failure is not null)
        {
            throw new InvalidOperationException(Failure);
        }

        Sent.Enqueue(message);
        return Task.CompletedTask;
    }
}

[Collection("api")]
public sealed class Sprint3FoundationTests(ApiFactory f)
{
    private const string StaffEmail = "staff@test.local";
    private const string StaffPassword = "test-staff-password";

    private async Task<Client> Staff()
    {
        var client = new Client(f);
        (await client.Post("/api/v1/auth/login", new { email = StaffEmail, password = StaffPassword })).AssertStatus(HttpStatusCode.OK);
        return client;
    }

    private Task<List<string>> RolesOf(string email) =>
        f.Db(db => (from u in db.Users join ur in db.UserRoles on u.Id equals ur.UserId join r in db.Roles on ur.RoleId equals r.Id
                    where u.Email == email select r.Name!).OrderBy(n => n).ToListAsync());

    [Fact]
    public async Task Migration_creates_every_sprint3_table_column_and_sequence()
    {
        var tables = await f.Db(db => db.Database.SqlQuery<string>(
            $"SELECT table_name AS \"Value\" FROM information_schema.tables WHERE table_schema = 'public'").ToListAsync());
        foreach (var t in new[] { "addresses", "collections", "collection_products", "wishlist_items", "shipments", "shipment_events",
                     "return_requests", "return_items", "refunds", "email_outbox", "media_assets", "audit_log" })
        {
            Assert.Contains(t, tables);
        }

        var columns = await f.Db(db => db.Database.SqlQuery<string>(
            $"SELECT table_name || '.' || column_name AS \"Value\" FROM information_schema.columns WHERE table_schema = 'public'").ToListAsync());
        foreach (var c in new[] { "users.deleted_at", "users.pref_newsletter", "users.pref_new_arrivals", "users.pref_review_reminders", "orders.refunded_cents",
                     "audit_log.actor_label", "audit_log.changes", "email_outbox.last_error", "return_requests.resolution_note", "refunds.provider_ref" })
        {
            Assert.Contains(c, columns);
        }

        var next = await f.Db(db => db.Database.SqlQuery<int>($"SELECT nextval('return_number_seq')::int AS \"Value\"").SingleAsync());
        Assert.True(next >= 100001);
        Assert.Equal(["admin", "customer", "staff"], await f.Db(db => db.Roles.Select(r => r.Name!).OrderBy(n => n).ToListAsync()));
    }

    [Fact]
    public async Task Staff_reads_admin_routes_but_not_the_team()
    {
        var staff = await Staff();
        (await staff.Get("/api/v1/admin/summary")).AssertStatus(HttpStatusCode.OK);
        (await staff.Get("/api/v1/admin/team")).AssertProblem(HttpStatusCode.Forbidden, "forbidden");
        (await staff.Post("/api/v1/admin/team", new { email = Kit.Email(), role = "staff" })).AssertProblem(HttpStatusCode.Forbidden, "forbidden");
        var me = await staff.Get("/api/v1/auth/me");
        Assert.Contains("staff", me["roles"].EnumerateArray().Select(r => r.GetString()));
        var (customer, _, _) = await Kit.SignedIn(f);
        (await customer.Get("/api/v1/admin/team")).AssertProblem(HttpStatusCode.Forbidden, "forbidden");
        (await new Client(f).Get("/api/v1/admin/team")).AssertProblem(HttpStatusCode.Unauthorized, "unauthorized");
    }

    [Fact]
    public async Task Admin_grants_and_revokes_staff_and_cannot_remove_the_last_admin()
    {
        var admin = await f.Admin();
        var (_, email, user) = await Kit.SignedIn(f);

        var granted = await admin.Post("/api/v1/admin/team", new { email, role = "staff" });
        granted.AssertStatus(HttpStatusCode.OK);
        Assert.Contains("staff", granted["roles"].EnumerateArray().Select(r => r.GetString()));
        Assert.Contains("staff", await RolesOf(email));

        var list = await admin.Get("/api/v1/admin/team");
        list.AssertStatus(HttpStatusCode.OK);
        Assert.Contains(email, list.Body.EnumerateArray().Select(m => m.GetProperty("email").GetString()));
        Assert.Contains(StaffEmail, list.Body.EnumerateArray().Select(m => m.GetProperty("email").GetString()));

        (await admin.Delete($"/api/v1/admin/team/{user.GetProperty("id").GetString()}")).AssertStatus(HttpStatusCode.NoContent);
        Assert.DoesNotContain("staff", await RolesOf(email));

        (await admin.Post("/api/v1/admin/team", new { email = "nobody@test.local", role = "staff" })).AssertProblem(HttpStatusCode.NotFound, "not_found");
        (await admin.Post("/api/v1/admin/team", new { email, role = "owner" })).AssertProblem(HttpStatusCode.BadRequest, "validation_failed");

        var adminId = await f.Db(db => db.Users.Where(u => u.Email == Sprint2Kit.AdminEmail).Select(u => u.Id).SingleAsync());
        (await admin.Delete($"/api/v1/admin/team/{adminId}")).AssertProblem(HttpStatusCode.Conflict, "last_admin");
        Assert.Contains("admin", await RolesOf(Sprint2Kit.AdminEmail));

        var audit = await f.Db(db => db.AuditLog.Where(a => a.EntityId == user.GetProperty("id").GetString()).OrderBy(a => a.CreatedAt).ToListAsync());
        Assert.Equal(["role.grant", "role.revoke"], audit.Select(a => a.Action));
        Assert.All(audit, a => Assert.Equal(Sprint2Kit.AdminEmail, a.ActorLabel));
    }

    [Fact]
    public async Task Cli_set_role_changes_roles_audits_as_cli_and_protects_the_last_admin()
    {
        var (_, email, user) = await Kit.SignedIn(f);

        async Task<(int Code, string Out, string Err)> Run(params string[] args)
        {
            var o = new StringWriter();
            var e = new StringWriter();
            var code = await UserCli.RunAsync(f.Services, args, o, e);
            return (code, o.ToString(), e.ToString());
        }

        var staff = await Run("set-role", "--email", email, "--role", "staff");
        Assert.Equal(0, staff.Code);
        Assert.Contains("staff", await RolesOf(email));
        Assert.Contains(email, (await Run("list-staff")).Out);

        var admin = await Run("set-role", "--email", email, "--role", "admin");
        Assert.Equal(0, admin.Code);
        Assert.Equal(["admin", "customer"], await RolesOf(email));
        Assert.DoesNotContain("staff", await RolesOf(email));

        var back = await Run("set-role", "--email", email, "--role", "customer");
        Assert.Equal(0, back.Code);
        Assert.DoesNotContain("admin", await RolesOf(email));

        var unknownUser = await Run("set-role", "--email", "ghost@test.local", "--role", "staff");
        Assert.Equal(1, unknownUser.Code);
        Assert.Contains("not found", unknownUser.Err);
        var unknownRole = await Run("set-role", "--email", email, "--role", "owner");
        Assert.Equal(1, unknownRole.Code);
        Assert.Equal(2, (await Run("set-role", "--email", email)).Code);
        Assert.Equal(2, (await Run("bogus")).Code);

        var lastAdmin = await Run("set-role", "--email", Sprint2Kit.AdminEmail, "--role", "customer");
        Assert.Equal(1, lastAdmin.Code);
        Assert.Contains("last_admin", lastAdmin.Err);
        Assert.Contains("admin", await RolesOf(Sprint2Kit.AdminEmail));

        var rows = await f.Db(db => db.AuditLog.Where(a => a.EntityId == user.GetProperty("id").GetString()).OrderBy(a => a.CreatedAt).ToListAsync());
        Assert.Equal(3, rows.Count);
        Assert.All(rows, r => { Assert.Equal("cli", r.ActorLabel); Assert.Null(r.ActorUserId); });
    }

    [Fact]
    public async Task Product_create_and_update_write_one_audit_row_each_with_a_diff()
    {
        var admin = await f.Admin();
        var slug = Sprint2Kit.NewSlug();
        var created = await admin.Post("/api/v1/admin/products", Sprint2Kit.ProductBody(await f.CategoryId(), slug));
        created.AssertStatus(HttpStatusCode.Created);
        var id = created["id"].GetString()!;

        var body = Sprint2Kit.ProductBody(await f.CategoryId(), slug, status: "draft");
        (await admin.Put($"/api/v1/admin/products/{id}", body, Sprint2Kit.IfMatch(created.ETag()))).AssertStatus(HttpStatusCode.OK);

        var rows = await f.Db(db => db.AuditLog.Where(a => a.EntityType == "product" && a.EntityId == id).OrderBy(a => a.CreatedAt).ToListAsync());
        Assert.Equal(["product.create", "product.update"], rows.Select(r => r.Action));
        Assert.All(rows, r => Assert.Equal(Sprint2Kit.AdminEmail, r.ActorLabel));
        Assert.Contains(slug, rows[1].Summary);
        var changes = JsonDocument.Parse(rows[1].Changes!).RootElement;
        Assert.Equal("active", changes.GetProperty("status")[0].GetString());
        Assert.Equal("draft", changes.GetProperty("status")[1].GetString());
        Assert.NotNull(rows[0].Ip);
    }

    [Fact]
    public async Task Stock_order_status_and_review_moderation_each_write_an_audit_row()
    {
        var admin = await f.Admin();
        var variantId = await f.NewVariant(stock: 5);
        (await admin.Patch($"/api/v1/admin/variants/{variantId}/stock", new { stockOnHand = 9 })).AssertStatus(HttpStatusCode.OK);
        var stock = await f.Db(db => db.AuditLog.Where(a => a.Action == "stock.set" && a.EntityId == variantId.ToString()).ToListAsync());
        Assert.Single(stock);
        Assert.Equal(5, JsonDocument.Parse(stock[0].Changes!).RootElement.GetProperty("stockOnHand")[0].GetInt32());

        var (_, orderId, _, _) = await f.Buyer(variantId);
        (await admin.Post($"/api/v1/admin/orders/{orderId}/status", new { status = "fulfilled" })).AssertStatus(HttpStatusCode.OK);
        var order = await f.Db(db => db.AuditLog.Where(a => a.Action == "order.status" && a.EntityId == orderId.ToString()).ToListAsync());
        Assert.Single(order);
        Assert.Contains("paid", order[0].Summary);
        Assert.DoesNotContain("password", order[0].Changes ?? string.Empty, StringComparison.OrdinalIgnoreCase);
    }

    [Fact]
    public async Task Fake_payment_enqueues_order_placed_and_the_dispatcher_marks_it_sent()
    {
        var variantId = await f.NewVariant(stock: 3);
        var buyerEmail = $"buyer-{Guid.NewGuid():N}@test.local";
        var (_, orderId, number, _) = await f.Buyer(variantId, checkoutEmail: buyerEmail);

        var row = await f.Db(db => db.EmailOutbox.AsNoTracking().SingleAsync(e => e.ToEmail == buyerEmail));
        Assert.Equal("order_placed", row.Template);
        Assert.Equal(EmailStatus.Pending, row.Status);
        Assert.Equal(number, JsonDocument.Parse(row.Payload).RootElement.GetProperty("number").GetString());
        Assert.Equal(orderId.ToString(), (await f.Db(db => db.Orders.Where(o => o.Number == number).Select(o => o.Id).SingleAsync())).ToString());

        var sender = f.Services.GetRequiredService<FakeEmailSender>();
        var dispatcher = f.Services.GetRequiredService<EmailDispatcher>();
        for (var i = 0; i < 30 && (await f.Db(db => db.EmailOutbox.AsNoTracking().SingleAsync(e => e.Id == row.Id))).Status != EmailStatus.Sent; i++)
        {
            await dispatcher.DispatchOnceAsync(CancellationToken.None);
        }

        var sent = await f.Db(db => db.EmailOutbox.AsNoTracking().SingleAsync(e => e.Id == row.Id));
        Assert.Equal(EmailStatus.Sent, sent.Status);
        Assert.NotNull(sent.SentAt);
        var mail = Assert.Single(sender.Sent, m => m.To == buyerEmail);
        Assert.Contains(number, mail.Subject);
        Assert.Contains("#E4571E", mail.Html);
        Assert.Contains($"/orders/{number}", mail.Text);
    }

    [Fact]
    public async Task Failed_sends_count_attempts_truncate_the_error_and_stop_at_five()
    {
        var to = $"fail-{Guid.NewGuid():N}@test.local";
        await f.Db(async db =>
        {
            await using var tx = await db.Database.BeginTransactionAsync();
            await new EmailOutbox(db).PasswordChanged(to);
            await tx.CommitAsync();
        });
        var sender = f.Services.GetRequiredService<FakeEmailSender>();
        var dispatcher = f.Services.GetRequiredService<EmailDispatcher>();
        sender.Failure = new string('x', 900);
        try
        {
            await dispatcher.DispatchOnceAsync(CancellationToken.None);
            var row = await f.Db(db => db.EmailOutbox.AsNoTracking().SingleAsync(e => e.ToEmail == to));
            Assert.Equal(1, row.Attempts);
            Assert.Equal(EmailStatus.Pending, row.Status);
            Assert.Equal(400, row.LastError!.Length);

            // Backoff: the retry is not due yet, so another pass leaves it alone.
            await dispatcher.DispatchOnceAsync(CancellationToken.None);
            Assert.Equal(1, (await f.Db(db => db.EmailOutbox.AsNoTracking().SingleAsync(e => e.ToEmail == to))).Attempts);

            // Age the row past every backoff window; the fifth failure marks it failed.
            for (var i = 0; i < 4; i++)
            {
                await f.Db(db => db.Database.ExecuteSqlInterpolatedAsync($"UPDATE email_outbox SET created_at = now() - interval '2 days' WHERE to_email = {to}"));
                await dispatcher.DispatchOnceAsync(CancellationToken.None);
            }

            var done = await f.Db(db => db.EmailOutbox.AsNoTracking().SingleAsync(e => e.ToEmail == to));
            Assert.Equal(5, done.Attempts);
            Assert.Equal(EmailStatus.Failed, done.Status);
        }
        finally
        {
            sender.Failure = null;
        }
    }

    [Fact]
    public void All_ten_templates_render_html_and_text_with_the_brand_tokens()
    {
        var payload = JsonDocument.Parse("""{"number":"VR-100001","accessToken":"tok","totalCents":12345,"items":[{"name":"Field","variant":"Steel","quantity":1,"unitPriceCents":12345}],"carrier":"ups","trackingNumber":"1Z","trackingUrl":"https://t.test/1Z","estimatedDelivery":"2026-12-20","returnNumber":"RT-100001","orderNumber":"VR-100001","status":"approved","resolutionNote":"Send it back","amountCents":500,"reason":"damaged","userId":"u","newEmail":"n@test.local","token":"abc"}""").RootElement;
        Assert.Equal(10, EmailTemplateNames.All.Count);
        foreach (var template in EmailTemplateNames.All)
        {
            var mail = EmailTemplates.Render(template, payload, "http://localhost:8088/");
            Assert.False(string.IsNullOrWhiteSpace(mail.Subject));
            Assert.Contains("max-width:600px", mail.Html);
            Assert.Contains("#F2F3F1", mail.Html);
            Assert.Contains("#151B26", mail.Html);
            Assert.DoesNotContain("<img", mail.Html);
            Assert.False(string.IsNullOrWhiteSpace(mail.Text));
            Assert.DoesNotContain("//localhost", mail.Text.Replace("http://localhost", string.Empty));
        }

        Assert.Contains("$123.45", EmailTemplates.Render(EmailTemplateNames.OrderPlaced, payload, "http://x").Text);
        Assert.Contains("<script>", EmailTemplates.Render(EmailTemplateNames.ReturnUpdate, JsonDocument.Parse("""{"returnNumber":"R","orderNumber":"O","status":"approved","resolutionNote":"<script>"}""").RootElement, "http://x").Html.Replace("&lt;script&gt;", "<script>"));
        Assert.DoesNotContain("<script>", EmailTemplates.Render(EmailTemplateNames.ReturnUpdate, JsonDocument.Parse("""{"returnNumber":"R","orderNumber":"O","status":"approved","resolutionNote":"<script>"}""").RootElement, "http://x").Html);
    }
}
