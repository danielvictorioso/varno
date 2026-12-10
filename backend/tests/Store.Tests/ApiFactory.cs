using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Store.Api.Data;
using Store.Api.Infrastructure.Email;
using Testcontainers.PostgreSql;

namespace Store.Tests;

/// <summary>Boots the API against a fresh Postgres container with migrations applied.</summary>
public class ApiFactory : WebApplicationFactory<Program>, IAsyncLifetime
{
    public const string WebhookSecret = "whsec_test_secret";

    private readonly PostgreSqlContainer _postgres = new PostgreSqlBuilder("postgres:17-alpine").Build();

    public string MediaRoot { get; } = Path.Combine(Path.GetTempPath(), "varno-media-" + Guid.NewGuid().ToString("N"));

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
        builder.UseSetting("Seed:StaffEmail", "staff@test.local");
        builder.UseSetting("Seed:StaffPassword", "test-staff-password");
        builder.UseSetting("Email:DispatcherEnabled", "false");
        builder.UseSetting("Seed:CustomerEmail", "customer@test.local");
        builder.UseSetting("Seed:CustomerPassword", "test-customer-password");
        builder.UseSetting("Seed:DemoHistory", "false");
        builder.UseSetting("Payments:Provider", "fake");
        builder.UseSetting("Stripe:WebhookSecret", WebhookSecret);
        builder.UseSetting("Media:Root", MediaRoot);
        builder.UseSetting("Web:Origin", "http://localhost:8088");
        builder.UseSetting("RateLimits:AuthPerMinute", "100000");
        builder.UseSetting("RateLimits:CartPerMinute", "100000");
        builder.UseSetting("Sweepers:ReservationIntervalSeconds", "100000");
        builder.UseSetting("Sweepers:IdempotencyIntervalMinutes", "100000");
        builder.ConfigureServices(services =>
        {
            services.AddSingleton<FakeEmailSender>();
            services.AddSingleton<IEmailSender>(sp => sp.GetRequiredService<FakeEmailSender>());
        });
    }
}

public sealed class LimitedApiFactory : ApiFactory
{
    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        base.ConfigureWebHost(builder);
        builder.UseSetting("RateLimits:AuthPerMinute", "3");
        builder.UseSetting("RateLimits:CartPerMinute", "3");
    }
}

public sealed class StripeApiFactory : ApiFactory
{
    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        base.ConfigureWebHost(builder);
        builder.UseSetting("Payments:Provider", "stripe");
        builder.UseSetting("Stripe:SecretKey", string.Empty);
    }
}

[CollectionDefinition("api")]
public sealed class ApiCollection : ICollectionFixture<ApiFactory>;
