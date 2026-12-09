using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using Store.Api.Data;
using Store.Api.Data.Seed;
using Store.Api.Domain;
using Store.Api.Features.Health;
using Store.Api.Infrastructure;

var builder = WebApplication.CreateBuilder(args);

builder.Logging.ClearProviders();
builder.Logging.AddJsonConsole();

builder.Services.AddDbContext<StoreDbContext>((sp, options) =>
{
    var connection = sp.GetRequiredService<IConfiguration>().GetConnectionString("Default")
        ?? throw new InvalidOperationException("ConnectionStrings:Default is not configured.");
    DbContextConfiguration.Configure(options, connection);
});

builder.Services
    .AddIdentityCore<AppUser>(o =>
    {
        o.User.RequireUniqueEmail = true;
        o.Password.RequiredLength = 10;
        o.Password.RequireDigit = false;
        o.Password.RequireUppercase = false;
        o.Password.RequireLowercase = false;
        o.Password.RequireNonAlphanumeric = false;
        o.Lockout.MaxFailedAccessAttempts = 5;
    })
    .AddRoles<AppRole>()
    .AddEntityFrameworkStores<StoreDbContext>();

builder.Services.AddStoreProblemDetails();

var app = builder.Build();

app.UseStoreProblemDetails();
app.MapHealth();

if (app.Environment.IsDevelopment() || app.Environment.IsEnvironment("E2E"))
{
    await using var scope = app.Services.CreateAsyncScope();
    await DatabaseSeeder.RunAsync(scope.ServiceProvider, app.Configuration);
}

await app.RunAsync();

public partial class Program;
