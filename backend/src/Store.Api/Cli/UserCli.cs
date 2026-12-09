using Microsoft.Extensions.DependencyInjection;
using Store.Api.Features.Admin;
using Store.Api.Infrastructure;

namespace Store.Api.Cli;

/// <summary>
/// <c>dotnet Store.Api.dll users set-role --email &lt;e&gt; --role &lt;customer|staff|admin&gt;</c> and <c>users list-staff</c>.
/// Runs instead of the web host; exit 0 on success, 1 for a refused or failed command, 2 for bad usage.
/// </summary>
public static class UserCli
{
    public const string Usage = "Usage: users set-role --email <email> --role <customer|staff|admin> | users list-staff";

    /// <param name="args">Everything after <c>users</c>.</param>
    public static async Task<int> RunAsync(IServiceProvider services, string[] args, TextWriter output, TextWriter error, CancellationToken ct = default)
    {
        if (args.Length == 0)
        {
            await error.WriteLineAsync(Usage);
            return 2;
        }

        await using var scope = services.CreateAsyncScope();
        var team = scope.ServiceProvider.GetRequiredService<ITeamService>();
        switch (args[0])
        {
            case "list-staff":
                foreach (var m in await team.ListAsync(ct))
                {
                    await output.WriteLineAsync($"{m.Email}\t{string.Join(',', m.Roles)}\t{m.DisplayName}");
                }

                return 0;
            case "set-role":
                var email = Option(args, "--email");
                var role = Option(args, "--role");
                if (string.IsNullOrWhiteSpace(email) || string.IsNullOrWhiteSpace(role))
                {
                    await error.WriteLineAsync("set-role needs --email and --role. " + Usage);
                    return 2;
                }

                try
                {
                    var member = await team.SetRoleAsync(email, role.Trim().ToLowerInvariant(), AuditActor.Cli, ct);
                    await output.WriteLineAsync($"{member.Email} now has roles: {string.Join(',', member.Roles)}");
                    return 0;
                }
                catch (ApiException ex)
                {
                    await error.WriteLineAsync(ex.Code == ProblemCodes.NotFound ? $"user not found: {email}" : ex.Message);
                    return 1;
                }

            default:
                await error.WriteLineAsync($"Unknown command '{args[0]}'. {Usage}");
                return 2;
        }
    }

    private static string? Option(string[] args, string name)
    {
        var i = Array.IndexOf(args, name);
        return i >= 0 && i + 1 < args.Length ? args[i + 1] : null;
    }
}
