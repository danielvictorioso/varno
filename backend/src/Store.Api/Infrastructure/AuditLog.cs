using System.Security.Claims;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Store.Api.Data;

namespace Store.Api.Infrastructure;

/// <summary>Who did it: a signed-in user, <c>cli</c> or <c>system</c>.</summary>
public sealed record AuditActor(Guid? UserId, string Label, string? Ip)
{
    public static AuditActor Cli { get; } = new(null, "cli", null);

    public static AuditActor System { get; } = new(null, "system", null);
}

public interface IAuditLog
{
    /// <summary>Inserts one audit_log row on the context's current connection, so it joins the caller's transaction.</summary>
    Task WriteAsync(string action, string entityType, string entityId, string summary, IReadOnlyDictionary<string, object?[]>? changes = null, CancellationToken ct = default);

    Task WriteAsync(AuditActor actor, string action, string entityType, string entityId, string summary, IReadOnlyDictionary<string, object?[]>? changes = null, CancellationToken ct = default);
}

public sealed class AuditLog(StoreDbContext db, IHttpContextAccessor accessor) : IAuditLog
{
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);

    public Task WriteAsync(string action, string entityType, string entityId, string summary, IReadOnlyDictionary<string, object?[]>? changes = null, CancellationToken ct = default) =>
        WriteAsync(CurrentActor(), action, entityType, entityId, summary, changes, ct);

    public async Task WriteAsync(AuditActor actor, string action, string entityType, string entityId, string summary, IReadOnlyDictionary<string, object?[]>? changes = null, CancellationToken ct = default)
    {
        var json = changes is { Count: > 0 } ? JsonSerializer.Serialize(changes, Json) : null;
        var label = Clip(actor.Label, 254);
        var ip = actor.Ip is null ? null : Clip(actor.Ip, 45);
        await db.Database.ExecuteSqlInterpolatedAsync(
            $"""
             INSERT INTO audit_log (id, actor_user_id, actor_label, action, entity_type, entity_id, summary, changes, ip, created_at)
             VALUES ({Guid.CreateVersion7()}, {actor.UserId}, {label}, {Clip(action, 60)}, {Clip(entityType, 40)}, {Clip(entityId, 64)}, {Clip(summary, 280)}, CAST({json} AS jsonb), {ip}, now())
             """, ct);
    }

    private AuditActor CurrentActor()
    {
        var http = accessor.HttpContext;
        var user = http?.User;
        if (http is null || user?.Identity?.IsAuthenticated != true)
        {
            return AuditActor.System;
        }

        var id = Guid.TryParse(user.FindFirstValue(ClaimTypes.NameIdentifier), out var parsed) ? parsed : (Guid?)null;
        var label = user.FindFirstValue(ClaimTypes.Email) ?? user.FindFirstValue(ClaimTypes.Name) ?? id?.ToString() ?? "unknown";
        // RemoteIpAddress is already the client address when the trusted proxy sent X-Forwarded-For.
        return new AuditActor(id, label, http.Connection.RemoteIpAddress?.ToString());
    }

    internal static string Clip(string value, int max) => value.Length <= max ? value : value[..max];

    /// <summary>Short text for a diff value; long strings are clipped so the log stays small.</summary>
    public static object? Short(object? value) => value is string s && s.Length > 200 ? s[..200] + "..." : value;
}

public static class AuditDiff
{
    /// <summary>Fields whose value differs, as { field: [before, after] }; a field missing on one side reads as null.</summary>
    public static Dictionary<string, object?[]> Between(IReadOnlyDictionary<string, object?> before, IReadOnlyDictionary<string, object?> after)
    {
        var changes = new Dictionary<string, object?[]>(StringComparer.Ordinal);
        foreach (var key in before.Keys.Union(after.Keys))
        {
            before.TryGetValue(key, out var b);
            after.TryGetValue(key, out var a);
            if (!Equals(b, a))
            {
                changes[key] = [AuditLog.Short(b), AuditLog.Short(a)];
            }
        }

        return changes;
    }
}

/// <summary>Human wording for audit summaries: statuses without underscores, money as dollars.</summary>
public static class AuditText
{
    /// <summary>Status words as the admin UI names them (fulfilled reads as packed, pending_payment as awaiting payment).</summary>
    public static string Status(string value) => value switch
    {
        "fulfilled" => "packed",
        "pending_payment" => "awaiting payment",
        _ => value.Replace('_', ' '),
    };
}
