using System.Globalization;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Store.Api.Data;
using Store.Api.Infrastructure;

namespace Store.Api.Features.Admin;

public interface IAdminAuditService
{
    Task<Page<AuditEntryDto>> ListAsync(string? q, string? entityType, string? actor, string? cursor, int? limit, CancellationToken ct);
}

public sealed class AdminAuditService(StoreDbContext db) : IAdminAuditService
{
    public async Task<Page<AuditEntryDto>> ListAsync(string? q, string? entityType, string? actor, string? cursor, int? limit, CancellationToken ct)
    {
        var take = Cursor.Limit(limit);
        var query = db.AuditLog.AsNoTracking().AsQueryable();
        if (!string.IsNullOrWhiteSpace(entityType))
        {
            var type = entityType.Trim();
            query = query.Where(a => a.EntityType == type);
        }

        if (!string.IsNullOrWhiteSpace(actor))
        {
            var who = Escape(actor);
            query = query.Where(a => EF.Functions.ILike(a.ActorLabel, who, "\\"));
        }

        if (!string.IsNullOrWhiteSpace(q))
        {
            var term = "%" + Escape(q) + "%";
            query = query.Where(a => EF.Functions.ILike(a.Summary, term, "\\") || EF.Functions.ILike(a.ActorLabel, term, "\\"));
        }

        if (!string.IsNullOrEmpty(cursor))
        {
            var parts = Cursor.Decode(cursor, 2);
            if (!long.TryParse(parts[0], NumberStyles.Integer, CultureInfo.InvariantCulture, out var ticks) || !Guid.TryParse(parts[1], out var id))
            {
                throw new ApiException(ProblemCodes.ValidationFailed, "The cursor is not valid.", [new ProblemError("cursor", "is not valid")]);
            }

            var created = new DateTimeOffset(ticks, TimeSpan.Zero);
            query = query.Where(a => a.CreatedAt < created || (a.CreatedAt == created && a.Id.CompareTo(id) < 0));
        }

        var rows = await query.OrderByDescending(a => a.CreatedAt).ThenByDescending(a => a.Id).Take(take + 1).ToListAsync(ct);
        string? next = null;
        if (rows.Count > take)
        {
            var last = rows[take - 1];
            next = Cursor.Encode(last.CreatedAt.UtcTicks.ToString(CultureInfo.InvariantCulture), last.Id.ToString());
        }

        var items = rows.Take(take).Select(a => new AuditEntryDto(
            a.Id, a.ActorLabel, a.Action, a.EntityType, a.EntityId, a.Summary,
            a.Changes is null ? null : JsonDocs.Parse(a.Changes), a.CreatedAt)).ToList();
        return new Page<AuditEntryDto>(items, next);
    }

    private static string Escape(string value) => value.Trim().Replace("\\", "\\\\").Replace("%", "\\%").Replace("_", "\\_");
}
