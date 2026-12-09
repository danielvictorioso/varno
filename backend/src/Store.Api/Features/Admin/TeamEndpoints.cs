using Store.Api.Domain;
using Store.Api.Infrastructure;

namespace Store.Api.Features.Admin;

public static class TeamEndpoints
{
    public static IEndpointRouteBuilder MapTeam(this RouteGroupBuilder admin)
    {
        var team = admin.MapGroup("/team").RequireAuthorization(Policies.AdminOnly);

        team.MapGet("", async (ITeamService service, CancellationToken ct) => Results.Ok(await service.ListAsync(ct)));
        team.MapPost("", async (TeamGrantRequest request, ITeamService service, CancellationToken ct) =>
        {
            new Validator()
                .Email(request.Email)
                .Require(request.Role is Roles.Staff or Roles.Admin, "role", "must be staff or admin")
                .ThrowIfInvalid();
            return Results.Ok(await service.SetRoleAsync(request.Email!, request.Role!, null, ct));
        });
        team.MapDelete("/{userId:guid}", async (Guid userId, ITeamService service, CancellationToken ct) =>
        {
            await service.RevokeAsync(userId, ct);
            return Results.NoContent();
        });
        return admin;
    }
}
