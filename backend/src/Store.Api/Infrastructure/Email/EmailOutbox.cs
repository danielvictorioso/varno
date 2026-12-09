using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Store.Api.Data;

namespace Store.Api.Infrastructure.Email;

public static class EmailTemplateNames
{
    public const string OrderPlaced = "order_placed";
    public const string OrderShipped = "order_shipped";
    public const string OrderDelivered = "order_delivered";
    public const string ReturnRequested = "return_requested";
    public const string ReturnUpdate = "return_update";
    public const string RefundIssued = "refund_issued";
    public const string EmailChangeConfirm = "email_change_confirm";
    public const string EmailChangeNotice = "email_change_notice";
    public const string PasswordChanged = "password_changed";
    public const string AccountDeleted = "account_deleted";

    public static readonly IReadOnlyList<string> All =
    [
        OrderPlaced, OrderShipped, OrderDelivered, ReturnRequested, ReturnUpdate, RefundIssued,
        EmailChangeConfirm, EmailChangeNotice, PasswordChanged, AccountDeleted,
    ];
}

public interface IEmailOutbox
{
    /// <summary>Inserts a pending email_outbox row on the context's current connection, so it joins the caller's transaction.</summary>
    Task Enqueue(string to, string template, object? payload, CancellationToken ct = default);
}

public sealed class EmailOutbox(StoreDbContext db) : IEmailOutbox
{
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);

    public async Task Enqueue(string to, string template, object? payload, CancellationToken ct = default)
    {
        if (!EmailTemplateNames.All.Contains(template))
        {
            throw new ArgumentException($"Unknown email template '{template}'.", nameof(template));
        }

        var json = JsonSerializer.Serialize(payload ?? new { }, Json);
        await db.Database.ExecuteSqlInterpolatedAsync(
            $"""
             INSERT INTO email_outbox (id, to_email, template, payload, status, attempts, created_at)
             VALUES ({Guid.CreateVersion7()}, {to}, {template}, CAST({json} AS jsonb), 'pending', 0, now())
             """, ct);
    }
}

public sealed record EmailLine(string Name, string Variant, int Quantity, int UnitPriceCents);

/// <summary>Typed entry points for each template; later batches call these inside their own transaction.</summary>
public static class EmailOutboxExtensions
{
    public static Task OrderPlaced(this IEmailOutbox outbox, string to, string number, string? accessToken, int totalCents, IReadOnlyList<EmailLine> items, CancellationToken ct = default) =>
        outbox.Enqueue(to, EmailTemplateNames.OrderPlaced, new { number, accessToken, totalCents, items }, ct);

    public static Task OrderShipped(this IEmailOutbox outbox, string to, string number, string carrier, string trackingNumber, string trackingUrl, string? estimatedDelivery, CancellationToken ct = default) =>
        outbox.Enqueue(to, EmailTemplateNames.OrderShipped, new { number, carrier, trackingNumber, trackingUrl, estimatedDelivery }, ct);

    public static Task OrderDelivered(this IEmailOutbox outbox, string to, string number, CancellationToken ct = default) =>
        outbox.Enqueue(to, EmailTemplateNames.OrderDelivered, new { number }, ct);

    public static Task ReturnRequested(this IEmailOutbox outbox, string to, string returnNumber, string orderNumber, CancellationToken ct = default) =>
        outbox.Enqueue(to, EmailTemplateNames.ReturnRequested, new { returnNumber, orderNumber }, ct);

    public static Task ReturnUpdate(this IEmailOutbox outbox, string to, string returnNumber, string orderNumber, string status, string? resolutionNote, CancellationToken ct = default) =>
        outbox.Enqueue(to, EmailTemplateNames.ReturnUpdate, new { returnNumber, orderNumber, status, resolutionNote }, ct);

    public static Task RefundIssued(this IEmailOutbox outbox, string to, string orderNumber, int amountCents, string reason, CancellationToken ct = default) =>
        outbox.Enqueue(to, EmailTemplateNames.RefundIssued, new { orderNumber, amountCents, reason }, ct);

    public static Task EmailChangeConfirm(this IEmailOutbox outbox, string newEmail, Guid userId, string token, CancellationToken ct = default) =>
        outbox.Enqueue(newEmail, EmailTemplateNames.EmailChangeConfirm, new { userId, newEmail, token }, ct);

    public static Task EmailChangeNotice(this IEmailOutbox outbox, string oldEmail, string newEmail, CancellationToken ct = default) =>
        outbox.Enqueue(oldEmail, EmailTemplateNames.EmailChangeNotice, new { newEmail }, ct);

    public static Task PasswordChanged(this IEmailOutbox outbox, string to, CancellationToken ct = default) =>
        outbox.Enqueue(to, EmailTemplateNames.PasswordChanged, new { }, ct);

    public static Task AccountDeleted(this IEmailOutbox outbox, string to, CancellationToken ct = default) =>
        outbox.Enqueue(to, EmailTemplateNames.AccountDeleted, new { }, ct);
}
