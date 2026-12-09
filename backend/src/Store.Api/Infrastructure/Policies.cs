using Microsoft.AspNetCore.Authorization;
using Store.Api.Domain;

namespace Store.Api.Infrastructure;

public static class Policies
{
    /// <summary>Every /api/v1/admin/* route.</summary>
    public const string StaffOrAdmin = "StaffOrAdmin";

    /// <summary>Refunds, /admin/team* and /admin/audit.</summary>
    public const string AdminOnly = "AdminOnly";

    public static void AddStorePolicies(this AuthorizationOptions o)
    {
        o.AddPolicy(StaffOrAdmin, p => p.RequireAuthenticatedUser().RequireRole(Roles.Staff, Roles.Admin));
        o.AddPolicy(AdminOnly, p => p.RequireAuthenticatedUser().RequireRole(Roles.Admin));
    }
}
