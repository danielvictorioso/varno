using Microsoft.AspNetCore.Authentication.Cookies;
using Microsoft.AspNetCore.Cors.Infrastructure;
using Microsoft.AspNetCore.HttpOverrides;
using Microsoft.AspNetCore.Identity;
using Store.Api.Data;
using Store.Api.Data.Seed;
using Store.Api.Domain;
using Store.Api.Features.Auth;
using Store.Api.Features.Cart;
using Store.Api.Features.Catalog;
using Store.Api.Features.Checkout;
using Store.Api.Features.Health;
using Store.Api.Features.Orders;
using Store.Api.Features.Payments;
using Store.Api.Infrastructure;

var builder = WebApplication.CreateBuilder(args);

builder.Logging.ClearProviders();
builder.Logging.AddJsonConsole(o =>
{
    o.IncludeScopes = true;
    o.UseUtcTimestamp = true;
});
builder.Logging.AddFilter("Microsoft.AspNetCore", LogLevel.Warning);
builder.Logging.AddFilter("Microsoft.EntityFrameworkCore", LogLevel.Warning);

builder.Services.AddDbContext<StoreDbContext>((sp, options) =>
{
    var connection = sp.GetRequiredService<IConfiguration>().GetConnectionString("Default")
        ?? throw new InvalidOperationException("ConnectionStrings:Default is not configured.");
    DbContextConfiguration.Configure(options, connection);
});

// X-Forwarded-* is honoured only from the API's own container network (where nginx lives) plus any extra
// CIDRs in ForwardedHeaders:KnownNetworks. The published host port is bound to 127.0.0.1 in compose, so an
// outside client can never reach the API directly and pick its own rate-limit partition.
var trustedNetworks = (builder.Configuration.GetSection("ForwardedHeaders:KnownNetworks").Get<string[]>() ?? []).ToList();
foreach (var nic in System.Net.NetworkInformation.NetworkInterface.GetAllNetworkInterfaces())
{
    if (nic.OperationalStatus != System.Net.NetworkInformation.OperationalStatus.Up
        || nic.NetworkInterfaceType == System.Net.NetworkInformation.NetworkInterfaceType.Loopback)
    {
        continue;
    }

    foreach (var unicast in nic.GetIPProperties().UnicastAddresses)
    {
        if (unicast.Address.AddressFamily == System.Net.Sockets.AddressFamily.InterNetwork && unicast.PrefixLength is > 0 and <= 32)
        {
            trustedNetworks.Add($"{MaskToNetwork(unicast.Address, unicast.PrefixLength)}/{unicast.PrefixLength}");
        }
    }
}

builder.Services.Configure<ForwardedHeadersOptions>(o =>
{
    o.ForwardedHeaders = ForwardedHeaders.XForwardedFor | ForwardedHeaders.XForwardedProto;
    o.ForwardLimit = 1;
    o.KnownIPNetworks.Clear();
    o.KnownProxies.Clear();
    foreach (var network in trustedNetworks.Where(n => !string.IsNullOrWhiteSpace(n)))
    {
        o.KnownIPNetworks.Add(System.Net.IPNetwork.Parse(network.Trim()));
    }
});

builder.Services
    .AddIdentityCore<AppUser>(o =>
    {
        o.User.RequireUniqueEmail = true;
        o.Password.RequiredLength = PasswordPolicy.Min;
        o.Password.RequireDigit = false;
        o.Password.RequireUppercase = false;
        o.Password.RequireLowercase = false;
        o.Password.RequireNonAlphanumeric = false;
        o.Password.RequiredUniqueChars = 1;
        o.Lockout.AllowedForNewUsers = true;
        o.Lockout.MaxFailedAccessAttempts = 5;
        o.Lockout.DefaultLockoutTimeSpan = TimeSpan.FromMinutes(15);
    })
    .AddRoles<AppRole>()
    .AddEntityFrameworkStores<StoreDbContext>()
    .AddSignInManager()
    .AddPasswordValidator<PasswordPolicy>();

builder.Services.AddAuthentication(IdentityConstants.ApplicationScheme).AddIdentityCookies();
builder.Services.AddOptions<CookieAuthenticationOptions>(IdentityConstants.ApplicationScheme)
    .Configure<IHostEnvironment>((o, env) =>
    {
        o.Cookie.Name = "store_session";
        o.Cookie.HttpOnly = true;
        o.Cookie.SameSite = SameSiteMode.Lax;
        o.Cookie.SecurePolicy = env.IsDevelopment() || env.IsEnvironment("E2E") ? CookieSecurePolicy.SameAsRequest : CookieSecurePolicy.Always;
        o.ExpireTimeSpan = TimeSpan.FromDays(14);
        o.SlidingExpiration = true;
        o.Events.OnRedirectToLogin = ctx =>
        {
            ctx.Response.StatusCode = StatusCodes.Status401Unauthorized;
            return Task.CompletedTask;
        };
        o.Events.OnRedirectToAccessDenied = ctx =>
        {
            ctx.Response.StatusCode = StatusCodes.Status403Forbidden;
            return Task.CompletedTask;
        };
    });
builder.Services.AddAuthorization();

builder.Services.AddCors();
builder.Services.AddOptions<CorsOptions>().Configure<IConfiguration>((o, config) => o.AddDefaultPolicy(policy =>
{
    var origin = config["Web:Origin"];
    if (!string.IsNullOrWhiteSpace(origin))
    {
        policy.WithOrigins(origin.TrimEnd('/'));
    }

    policy.AllowAnyHeader().AllowAnyMethod().AllowCredentials();
}));

builder.Services.AddStoreRateLimiting();
builder.Services.AddHttpContextAccessor();

builder.Services.AddScoped<ICartService, CartService>();
builder.Services.AddScoped<ICatalogService, CatalogService>();
builder.Services.AddScoped<ICheckoutService, CheckoutService>();
builder.Services.AddScoped<IOrderPaymentService, OrderPaymentService>();
builder.Services.AddScoped<IOrderQueryService, OrderQueryService>();
builder.Services.AddScoped<IPaymentGateway>(sp =>
    string.Equals(sp.GetRequiredService<IConfiguration>()["Payments:Provider"], "stripe", StringComparison.OrdinalIgnoreCase)
        ? ActivatorUtilities.CreateInstance<StripePaymentGateway>(sp)
        : new FakePaymentGateway());
builder.Services.AddSingleton<ReservationSweeper>();
builder.Services.AddHostedService(sp => sp.GetRequiredService<ReservationSweeper>());
builder.Services.AddSingleton<IdempotencyKeySweeper>();
builder.Services.AddHostedService(sp => sp.GetRequiredService<IdempotencyKeySweeper>());

var app = builder.Build();

app.UseForwardedHeaders();
app.UseMiddleware<RequestLoggingMiddleware>();
app.UseStoreProblems();
app.UseCors();
app.UseMiddleware<CsrfMiddleware>();
app.UseRouting();
app.UseRateLimiter();
app.UseAuthentication();
app.UseAuthorization();

app.MapHealth();
app.MapAuth();
app.MapCatalog();
app.MapCart();
app.MapCheckout();
app.MapPayments();
app.MapOrders();

if (app.Environment.IsDevelopment() || app.Environment.IsEnvironment("E2E"))
{
    await using var scope = app.Services.CreateAsyncScope();
    await DatabaseSeeder.RunAsync(scope.ServiceProvider, app.Configuration);
}

await app.RunAsync();

static System.Net.IPAddress MaskToNetwork(System.Net.IPAddress address, int prefixLength)
{
    var bytes = address.GetAddressBytes();
    for (var i = 0; i < bytes.Length; i++)
    {
        var bits = Math.Clamp(prefixLength - i * 8, 0, 8);
        bytes[i] &= (byte)(0xFF << (8 - bits));
    }

    return new System.Net.IPAddress(bytes);
}

public partial class Program;
