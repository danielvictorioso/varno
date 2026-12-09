using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using Store.Api.Data;
using Store.Api.Domain;
using Store.Api.Infrastructure;

namespace Store.Api.Features.Admin;

public sealed record TeamMemberDto(Guid Id, string Email, string DisplayName, IReadOnlyList<string> Roles);

public sealed record TeamGrantRequest(string? Email, string? Role);

public interface ITeamService
{
    Task<IReadOnlyList<TeamMemberDto>> ListAsync(CancellationToken ct);

    /// <summary>Makes <paramref name="role"/> the account's one privileged role (customer removes staff and admin). Writes the audit row.</summary>
    Task<TeamMemberDto> SetRoleAsync(string email, string role, AuditActor? actor, CancellationToken ct);

    Task RevokeAsync(Guid userId, CancellationToken ct);
}

public sealed class TeamService(StoreDbContext db, UserManager<AppUser> users, RoleManager<AppRole> roles, IAuditLog audit, IHttpContextAccessor accessor) : ITeamService
{
    public static readonly string[] AllRoles = [Roles.Customer, Roles.Staff, Roles.Admin];

    public async Task<IReadOnlyList<TeamMemberDto>> ListAsync(CancellationToken ct)
    {
        var rows = await (
            from u in db.Users.AsNoTracking()
            join ur in db.UserRoles on u.Id equals ur.UserId
            join r in db.Roles on ur.RoleId equals r.Id
            where r.Name == Roles.Staff || r.Name == Roles.Admin
            select new { u.Id, u.Email, u.DisplayName, Role = r.Name }).ToListAsync(ct);
        var ids = rows.Select(r => r.Id).Distinct().ToList();
        var allRoles = await (
            from ur in db.UserRoles.AsNoTracking()
            join r in db.Roles on ur.RoleId equals r.Id
            where ids.Contains(ur.UserId)
            select new { ur.UserId, r.Name }).ToListAsync(ct);
        return rows.GroupBy(r => r.Id).Select(g => new TeamMemberDto(
                g.Key, g.First().Email ?? string.Empty, g.First().DisplayName,
                [.. allRoles.Where(a => a.UserId == g.Key).Select(a => a.Name!).Order(StringComparer.Ordinal)]))
            .OrderBy(m => m.Email, StringComparer.OrdinalIgnoreCase).ToList();
    }

    public async Task<TeamMemberDto> SetRoleAsync(string email, string role, AuditActor? actor, CancellationToken ct)
    {
        if (!AllRoles.Contains(role))
        {
            throw new ApiException(ProblemCodes.ValidationFailed, "role is not valid.", [new ProblemError("role", "must be customer, staff or admin")]);
        }

        var user = await users.FindByEmailAsync(email.Trim()) ?? throw new ApiException(ProblemCodes.NotFound, "No account has that email.");
        if (user.DeletedAt is not null)
        {
            throw new ApiException(ProblemCodes.NotFound, "No account has that email.");
        }

        await using var tx = await db.Database.BeginTransactionAsync(ct);
        // One writer at a time, so two concurrent demotions cannot each see "another admin exists".
        await db.Database.ExecuteSqlInterpolatedAsync($"SELECT pg_advisory_xact_lock(hashtext('team-roles'))", ct);

        var current = (await users.GetRolesAsync(user)).ToList();
        var wasAdmin = current.Contains(Roles.Admin);
        if (wasAdmin && role != Roles.Admin)
        {
            var selfDemotion = actor is null && accessor.HttpContext?.User is { Identity.IsAuthenticated: true } p
                && Guid.TryParse(p.FindFirst(System.Security.Claims.ClaimTypes.NameIdentifier)?.Value, out var me) && me == user.Id;
            var admins = (await users.GetUsersInRoleAsync(Roles.Admin)).Count;
            if (selfDemotion || admins <= 1)
            {
                throw new ApiException(ProblemCodes.LastAdmin, selfDemotion
                    ? "last_admin: an admin cannot demote themselves."
                    : "last_admin: this is the only admin, so it cannot be demoted.");
            }
        }

        foreach (var name in new[] { Roles.Customer, Roles.Staff, Roles.Admin })
        {
            if (!await roles.RoleExistsAsync(name))
            {
                Ensure(await roles.CreateAsync(new AppRole(name)));
            }
        }

        var before = current.Order(StringComparer.Ordinal).ToArray();
        foreach (var drop in current.Where(r => r is Roles.Staff or Roles.Admin && r != role))
        {
            Ensure(await users.RemoveFromRoleAsync(user, drop));
        }

        if (!await users.IsInRoleAsync(user, role))
        {
            Ensure(await users.AddToRoleAsync(user, role));
        }

        var after = (await users.GetRolesAsync(user)).Order(StringComparer.Ordinal).ToArray();
        if (!before.SequenceEqual(after))
        {
            Ensure(await users.UpdateSecurityStampAsync(user));
            var granting = role is Roles.Staff or Roles.Admin;
            var action = granting ? "role.grant" : "role.revoke";
            var dropped = before.Contains(Roles.Admin) ? Roles.Admin : Roles.Staff;
            var summary = granting ? $"Granted {role} to {user.Email}" : $"Removed {dropped} from {user.Email}";
            var changes = new Dictionary<string, object?[]> { ["roles"] = [string.Join(',', before), string.Join(',', after)] };
            if (actor is null)
            {
                await audit.WriteAsync(action, "user", user.Id.ToString(), summary, changes, ct);
            }
            else
            {
                await audit.WriteAsync(actor, action, "user", user.Id.ToString(), summary, changes, ct);
            }
        }

        await tx.CommitAsync(ct);
        return new TeamMemberDto(user.Id, user.Email ?? string.Empty, user.DisplayName, after);
    }

    public async Task RevokeAsync(Guid userId, CancellationToken ct)
    {
        var email = await db.Users.AsNoTracking().Where(u => u.Id == userId).Select(u => u.Email).FirstOrDefaultAsync(ct)
            ?? throw new ApiException(ProblemCodes.NotFound, "That account does not exist.");
        await SetRoleAsync(email!, Roles.Customer, null, ct);
    }

    private static void Ensure(IdentityResult result)
    {
        if (!result.Succeeded)
        {
            throw new InvalidOperationException(string.Join("; ", result.Errors.Select(e => e.Description)));
        }
    }
}
