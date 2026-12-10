using Microsoft.EntityFrameworkCore;
using Npgsql;

namespace Store.Api.Data;

public static class DbContextConfiguration
{
    public static void Configure(DbContextOptionsBuilder options, string connectionString) =>
        options.UseNpgsql(Harden(connectionString)).UseSnakeCaseNamingConvention();

    /// <summary>
    /// Turns off GSS (Kerberos) encryption negotiation unless the connection string asks for it.
    /// Npgsql's default (Prefer) calls into the native GSSAPI library on every new physical connection;
    /// on the Alpine runtime that library segfaulted the process when the pool grew under load, and the
    /// probe added latency to each new connection. The store authenticates with a password over a private
    /// network, so GSS is never used.
    /// </summary>
    public static string Harden(string connectionString)
    {
        var builder = new NpgsqlConnectionStringBuilder(connectionString);
        if (!ExplicitlySet(connectionString))
        {
            builder.GssEncryptionMode = GssEncryptionMode.Disable;
        }

        return builder.ConnectionString;
    }

    private static bool ExplicitlySet(string connectionString) =>
        connectionString.Contains("GSS Encryption Mode", StringComparison.OrdinalIgnoreCase)
        || connectionString.Contains("GssEncryptionMode", StringComparison.OrdinalIgnoreCase);
}
