using Npgsql;
using Store.Api.Data;

namespace Store.Tests;

public sealed class DbConnectionTests
{
    [Fact]
    public void Gss_encryption_is_off_unless_the_connection_string_asks_for_it()
    {
        // GSS negotiation on Alpine segfaulted the api under load (crash report: UnixNegotiateAuthenticationPal from Npgsql.GSSEncrypt).
        var hardened = new NpgsqlConnectionStringBuilder(DbContextConfiguration.Harden("Host=db;Database=store;Username=store;Password=x"));
        Assert.Equal(GssEncryptionMode.Disable, hardened.GssEncryptionMode);
        Assert.Equal("db", hardened.Host);
        Assert.Equal("x", hardened.Password);

        var chosen = new NpgsqlConnectionStringBuilder(DbContextConfiguration.Harden("Host=db;GSS Encryption Mode=Require"));
        Assert.Equal(GssEncryptionMode.Require, chosen.GssEncryptionMode);
    }
}
