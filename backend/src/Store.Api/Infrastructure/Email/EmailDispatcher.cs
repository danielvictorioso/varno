using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;
using Store.Api.Data;
using Store.Api.Domain;

namespace Store.Api.Infrastructure.Email;

/// <summary>Sends pending email_outbox rows every few seconds; max 5 attempts, backoff 2^n minutes after the row was created.</summary>
public sealed class EmailDispatcher(IServiceScopeFactory scopes, IOptions<EmailOptions> options, IConfiguration config, ILogger<EmailDispatcher> logger) : BackgroundService
{
    public const int MaxAttempts = 5;
    private const int Batch = 20;

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        if (!options.Value.DispatcherEnabled)
        {
            return;
        }

        var interval = TimeSpan.FromSeconds(Math.Max(1, options.Value.DispatchIntervalSeconds));
        using var timer = new PeriodicTimer(interval);
        do
        {
            try
            {
                await DispatchOnceAsync(stoppingToken);
            }
            catch (Exception ex) when (ex is not OperationCanceledException)
            {
                logger.LogError(ex, "Email dispatch pass failed");
            }
        }
        while (await timer.WaitForNextTickAsync(stoppingToken));
    }

    /// <summary>One pass over due rows; returns how many were sent. Public so tests can drive it without the timer.</summary>
    public async Task<int> DispatchOnceAsync(CancellationToken ct)
    {
        await using var scope = scopes.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<StoreDbContext>();
        var sender = scope.ServiceProvider.GetRequiredService<IEmailSender>();
        var origin = config["Web:Origin"] ?? "http://localhost:8088";

        await using var tx = await db.Database.BeginTransactionAsync(ct);
        var due = await db.EmailOutbox
            .FromSqlInterpolated($"""
                SELECT * FROM email_outbox
                WHERE status = 'pending' AND (attempts = 0 OR created_at + (power(2, attempts) * interval '1 minute') <= now())
                ORDER BY created_at LIMIT {Batch} FOR UPDATE SKIP LOCKED
                """)
            .ToListAsync(ct);

        var sent = 0;
        foreach (var row in due)
        {
            try
            {
                var rendered = EmailTemplates.Render(row.Template, JsonDocument.Parse(row.Payload).RootElement, origin);
                await sender.SendAsync(new EmailMessage(row.ToEmail, rendered.Subject, rendered.Html, rendered.Text), ct);
                row.Status = EmailStatus.Sent;
                row.SentAt = DateTimeOffset.UtcNow;
                row.LastError = null;
                sent++;
            }
            catch (Exception ex) when (ex is not OperationCanceledException)
            {
                row.Attempts++;
                row.LastError = ex.Message.Length > 400 ? ex.Message[..400] : ex.Message;
                if (row.Attempts >= MaxAttempts)
                {
                    row.Status = EmailStatus.Failed;
                }

                logger.LogWarning("Email {Id} ({Template}) attempt {Attempt} failed: {Error}", row.Id, row.Template, row.Attempts, row.LastError);
            }
        }

        await db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);
        return sent;
    }
}
