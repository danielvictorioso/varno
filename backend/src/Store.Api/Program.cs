using Microsoft.AspNetCore.Authentication.Cookies;
using Microsoft.AspNetCore.Cors.Infrastructure;
using Microsoft.AspNetCore.HttpOverrides;
using Microsoft.AspNetCore.Identity;
using Store.Api.Cli;
using Store.Api.Data;
using Store.Api.Data.Seed;
using Store.Api.Domain;
using Store.Api.Features.Account;
using Store.Api.Features.Admin;
using Store.Api.Features.Auth;
using Store.Api.Features.Cart;
using Store.Api.Features.Catalog;
using Store.Api.Features.Collections;
using Store.Api.Features.Checkout;
using Store.Api.Features.Health;
using Store.Api.Features.Media;
using Store.Api.Features.Orders;
using Store.Api.Features.Payments;
using Store.Api.Features.Returns;
using Store.Api.Features.Reviews;
using Store.Api.Features.Wishlist;
using Store.Api.Infrastructure;
using Store.Api.Infrastructure.Email;

var builder = WebApplication.CreateBuilder(args);

builder.Logging.ClearProviders();
builder.Logging.AddJsonConsole(o =>
{
    o.IncludeScopes = true;
    o.UseUtcTimestamp = true;
});
builder.Logging.AddFilter("Microsoft.AspNetCore", LogLevel.Warning);
builder.Logging.AddFilter("Microsoft.EntityFrameworkCore", LogLevel.Warning);
if (args is ["users", ..])
{
    // CLI mode: keep stdout to the command output; DataProtection key warnings are irrelevant for a one-shot command.
    builder.Logging.AddFilter("Microsoft.AspNetCore.DataProtection", LogLevel.Error);
}

builder.Services.AddDbContext<StoreDbContext>((sp, options) =>
{
    var connection = sp.GetRequiredService<IConfiguration>().GetConnectionString("Default")
        ?? throw new InvalidOperationException("ConnectionStrings:Default is not configured.");
    DbContextConfiguration.Configure(options, connection);
});

// X-Forwarded-* is honoured only when the direct peer is a named proxy container (see TrustedProxies).
builder.Services.AddSingleton<TrustedProxies>();

builder.Services.Configure<ForwardedHeadersOptions>(o =>
{
    o.ForwardedHeaders = ForwardedHeaders.XForwardedFor | ForwardedHeaders.XForwardedProto;
    o.ForwardLimit = 1;
    o.KnownIPNetworks.Clear();
    o.KnownProxies.Clear();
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
    .AddDefaultTokenProviders()
    .AddPasswordValidator<PasswordPolicy>();

// Revoked sessions and soft-deleted users fail on their very next request, and email-change tokens last 24 hours.
builder.Services.Configure<SecurityStampValidatorOptions>(o => o.ValidationInterval = TimeSpan.Zero);
builder.Services.Configure<DataProtectionTokenProviderOptions>(o => o.TokenLifespan = TimeSpan.FromHours(24));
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
builder.Services.AddAuthorization(o => o.AddStorePolicies());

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

builder.Services.AddScoped<IAccountService, AccountService>();
builder.Services.AddScoped<IMediaService, MediaService>();
builder.Services.AddScoped<ICartService, CartService>();
builder.Services.AddScoped<ICatalogService, CatalogService>();
builder.Services.AddScoped<ICollectionService, CollectionService>();
builder.Services.AddScoped<ICheckoutService, CheckoutService>();
builder.Services.AddScoped<IOrderPaymentService, OrderPaymentService>();
builder.Services.AddScoped<IOrderQueryService, OrderQueryService>();
builder.Services.AddScoped<IReviewService, ReviewService>();
builder.Services.AddScoped<IAdminSummaryService, AdminSummaryService>();
builder.Services.AddScoped<IAdminProductService, AdminProductService>();
builder.Services.AddScoped<IAdminOrderService, AdminOrderService>();
builder.Services.AddScoped<IAdminReviewService, AdminReviewService>();
builder.Services.AddScoped<IAdminReturnService, AdminReturnService>();
builder.Services.AddScoped<IShipmentService, ShipmentService>();
builder.Services.AddScoped<IRefundService, RefundService>();
builder.Services.AddScoped<IAdminCustomerService, AdminCustomerService>();
builder.Services.AddScoped<IAdminAnalyticsService, AdminAnalyticsService>();
builder.Services.AddScoped<IAdminAuditService, AdminAuditService>();
builder.Services.AddScoped<IWishlistService, WishlistService>();
builder.Services.AddScoped<IReturnService, ReturnService>();
builder.Services.AddScoped<ITeamService, TeamService>();
builder.Services.AddScoped<IAuditLog, AuditLog>();
builder.Services.AddScoped<IEmailOutbox, EmailOutbox>();
builder.Services.AddOptions<EmailOptions>().Bind(builder.Configuration.GetSection("Email"));
builder.Services.AddSingleton<IEmailSender, MailKitEmailSender>();
builder.Services.AddSingleton<EmailDispatcher>();
builder.Services.AddHostedService(sp => sp.GetRequiredService<EmailDispatcher>());
builder.Services.AddScoped<IPaymentGateway>(sp =>
    string.Equals(sp.GetRequiredService<IConfiguration>()["Payments:Provider"], "stripe", StringComparison.OrdinalIgnoreCase)
        ? ActivatorUtilities.CreateInstance<StripePaymentGateway>(sp)
        : new FakePaymentGateway());
builder.Services.AddSingleton<ReservationSweeper>();
builder.Services.AddHostedService(sp => sp.GetRequiredService<ReservationSweeper>());
builder.Services.AddSingleton<IdempotencyKeySweeper>();
builder.Services.AddHostedService(sp => sp.GetRequiredService<IdempotencyKeySweeper>());

var app = builder.Build();

// CLI mode: `dotnet Store.Api.dll users ...` runs a command against the database instead of starting the web host.
if (args is ["users", ..])
{
    return await UserCli.RunAsync(app.Services, args[1..], Console.Out, Console.Error);
}

// Empty KnownProxies/KnownIPNetworks make the inner middleware trust its caller; the gate is the peer check.
app.UseWhen(
    ctx => ctx.RequestServices.GetRequiredService<TrustedProxies>().IsTrusted(ctx.Connection.RemoteIpAddress),
    branch => branch.UseForwardedHeaders());
app.UseMiddleware<SecurityHeadersMiddleware>();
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
app.MapAccount();
app.MapMedia();
app.MapCatalog();
app.MapCollections();
app.MapCart();
app.MapCheckout();
app.MapPayments();
app.MapOrders();
app.MapReviews();
app.MapWishlist();
app.MapReturns();
app.MapAdmin();

if (app.Environment.IsDevelopment() || app.Environment.IsEnvironment("E2E"))
{
    await using var scope = app.Services.CreateAsyncScope();
    await DatabaseSeeder.RunAsync(scope.ServiceProvider, app.Configuration);
}

await app.RunAsync();
return 0;

public partial class Program;
