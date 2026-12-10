using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Mvc;
using Store.Api.Domain;
using Store.Api.Features.Auth;
using Store.Api.Infrastructure;

namespace Store.Api.Features.Account;

public static class AccountEndpoints
{
    public static IEndpointRouteBuilder MapAccount(this IEndpointRouteBuilder app)
    {
        var group = app.MapGroup("/api/v1/account");

        // Public: the link in the email opens it, signed in or not.
        group.MapPost("/email/confirm", ConfirmEmail).RequireRateLimiting(RateLimiting.Auth);

        var me = group.MapGroup(string.Empty).RequireAuthorization();
        me.MapGet("", async (HttpContext http, UserManager<AppUser> users, IAccountService account, CancellationToken ct) =>
            Results.Ok(await account.GetAsync(await Current(http, users), ct)));
        me.MapPatch("", async (UpdateAccountRequest request, HttpContext http, UserManager<AppUser> users, IAccountService account, CancellationToken ct) =>
            Results.Ok(await account.UpdateAsync(await Current(http, users), request, ct)));
        me.MapPost("/email", async (ChangeEmailRequest request, HttpContext http, UserManager<AppUser> users, IAccountService account, CancellationToken ct) =>
            Results.Json(await account.RequestEmailChangeAsync(await Current(http, users), request, ct), statusCode: StatusCodes.Status202Accepted)).RequireRateLimiting(RateLimiting.Auth);
        me.MapPost("/password", ChangePassword);
        me.MapPost("/sessions/revoke", async (ReauthRequest request, HttpContext http, UserManager<AppUser> users, SignInManager<AppUser> signIn, IAccountService account, CancellationToken ct) =>
        {
            await account.RevokeSessionsAsync(await Current(http, users), request, ct);
            await signIn.SignOutAsync();
            return Results.NoContent();
        });
        me.MapDelete("", async ([FromBody] DeleteAccountRequest request, HttpContext http, UserManager<AppUser> users, SignInManager<AppUser> signIn, IAccountService account, CancellationToken ct) =>
        {
            await account.DeleteAsync(await Current(http, users), request, ct);
            await signIn.SignOutAsync();
            return Results.NoContent();
        });

        me.MapGet("/addresses", async (HttpContext http, UserManager<AppUser> users, IAccountService account, CancellationToken ct) =>
            Results.Ok(await account.ListAddressesAsync((await Current(http, users)).Id, ct)));
        me.MapPost("/addresses", async (AddressRequest request, HttpContext http, UserManager<AppUser> users, IAccountService account, CancellationToken ct) =>
            Results.Json(await account.CreateAddressAsync((await Current(http, users)).Id, request, ct), statusCode: StatusCodes.Status201Created));
        me.MapPut("/addresses/{id:guid}", async (Guid id, AddressRequest request, HttpContext http, UserManager<AppUser> users, IAccountService account, CancellationToken ct) =>
            Results.Ok(await account.UpdateAddressAsync((await Current(http, users)).Id, id, request, ct)));
        me.MapDelete("/addresses/{id:guid}", async (Guid id, HttpContext http, UserManager<AppUser> users, IAccountService account, CancellationToken ct) =>
        {
            await account.DeleteAddressAsync((await Current(http, users)).Id, id, ct);
            return Results.NoContent();
        });
        return app;
    }

    private static async Task<AppUser> Current(HttpContext http, UserManager<AppUser> users)
    {
        var user = await users.GetUserAsync(http.User);
        return user is null || user.DeletedAt is not null ? throw new ApiException(ProblemCodes.Unauthorized) : user;
    }

    private static async Task<IResult> ChangePassword(ChangePasswordRequest request, HttpContext http, UserManager<AppUser> users, SignInManager<AppUser> signIn, IAccountService account, CancellationToken ct)
    {
        var user = await Current(http, users);
        await account.ChangePasswordAsync(user, request, ct);
        await signIn.RefreshSignInAsync(user);
        return Results.NoContent();
    }

    private static async Task<IResult> ConfirmEmail(ConfirmEmailRequest request, HttpContext http, UserManager<AppUser> users, SignInManager<AppUser> signIn, IAccountService account, CancellationToken ct)
    {
        var user = await account.ConfirmEmailChangeAsync(request, ct);
        // The security stamp changed, so the session that confirmed it (if it is this user's) is signed in again.
        var signedIn = http.User.Identity?.IsAuthenticated == true && users.GetUserId(http.User) == user.Id.ToString();
        if (signedIn)
        {
            await signIn.SignInAsync(user, isPersistent: true);
        }

        return Results.Ok(await AuthEndpoints.ToDto(users, user));
    }
}
