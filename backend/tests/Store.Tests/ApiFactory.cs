using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.EntityFrameworkCore;
using Store.Api.Data;
using Testcontainers.PostgreSql;

namespace Store.Tests;

/// <summary>Boots the API against a fresh Postgres container with migrations applied.</summary>
public sealed class ApiFactory : WebApplicationFactory<Program>, IAsyncLifetime
{
    private readonly PostgreSqlContainer _postgres = new PostgreSqlBuilder("postgres:17-alpine").Build();

    public string ConnectionString => _postgres.GetConnectionString();

    async Task IAsyncLifetime.InitializeAsync()
    {
        await _postgres.StartAsync();

        var options = new DbContextOptionsBuilder<StoreDbContext>();
        DbContextConfiguration.Configure(options, ConnectionString);
        await using var db = new StoreDbContext(options.Options);
        await db.Database.MigrateAsync();
    }

    async Task IAsyncLifetime.DisposeAsync()
    {
        await DisposeAsync();
        await _postgres.DisposeAsync();
    }

    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        builder.UseEnvironment("E2E");
        builder.UseSetting("ConnectionStrings:Default", ConnectionString);
        builder.UseSetting("Seed:AdminEmail", "admin@test.local");
        builder.UseSetting("Seed:AdminPassword", "test-admin-password");
        builder.UseSetting("Seed:CustomerEmail", "customer@test.local");
        builder.UseSetting("Seed:CustomerPassword", "test-customer-password");
    }
}
