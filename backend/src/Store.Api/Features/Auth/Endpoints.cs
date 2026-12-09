using Microsoft.AspNetCore.Identity;
using Store.Api.Domain;
using Store.Api.Features.Cart;
using Store.Api.Infrastructure;

namespace Store.Api.Features.Auth;

public static class AuthEndpoints
{
    public static IEndpointRouteBuilder MapAuth(this IEndpointRouteBuilder app)
    {
        var group = app.MapGroup("/api/v1/auth");
        group.MapPost("/register", Register).RequireRateLimiting(RateLimiting.Auth);
        group.MapPost("/login", Login).RequireRateLimiting(RateLimiting.Auth);
        group.MapPost("/logout", Logout).RequireAuthorization();
        group.MapGet("/me", Me);
        return app;
    }

    internal static async Task<UserDto> ToDto(UserManager<AppUser> users, AppUser user) =>
        new(user.Id, user.Email ?? string.Empty, user.DisplayName, [.. (await users.GetRolesAsync(user)).Order()]);

    private static async Task<IResult> Register(RegisterRequest request, UserManager<AppUser> users, SignInManager<AppUser> signIn, ICartService carts)
    {
        var v = new Validator().Email(request.Email).Text(request.DisplayName, "displayName", 1, 80).NoControlChars(request.DisplayName, "displayName");
        var passwordProblem = PasswordPolicy.Check(request.Password);
        v.Require(passwordProblem is null, "password", passwordProblem ?? string.Empty);
        v.ThrowIfInvalid();

        var email = request.Email!.Trim();
        if (await users.FindByEmailAsync(email) is not null)
        {
            throw new ApiException(ProblemCodes.EmailTaken, "An account with this email already exists.", [new ProblemError("email", "is already registered")]);
        }

        var user = new AppUser { UserName = email, Email = email, DisplayName = request.DisplayName!.Trim() };
        var created = await users.CreateAsync(user, request.Password!);
        if (!created.Succeeded)
        {
            if (created.Errors.Any(e => e.Code is "DuplicateEmail" or "DuplicateUserName"))
            {
                throw new ApiException(ProblemCodes.EmailTaken, "An account with this email already exists.", [new ProblemError("email", "is already registered")]);
            }

            throw new ApiException(ProblemCodes.ValidationFailed, "The account could not be created.",
                [.. created.Errors.Select(e => new ProblemError("password", e.Description))]);
        }

        await users.AddToRoleAsync(user, Roles.Customer);
        await signIn.SignInAsync(user, isPersistent: true);
        await carts.MergeGuestIntoAsync(user.Id);
        return Results.Json(await ToDto(users, user), statusCode: StatusCodes.Status201Created);
    }

    private static async Task<IResult> Login(LoginRequest request, UserManager<AppUser> users, SignInManager<AppUser> signIn, ICartService carts)
    {
        new Validator().Require(!string.IsNullOrWhiteSpace(request.Email), "email", "is required")
            .Require(!string.IsNullOrEmpty(request.Password), "password", "is required").ThrowIfInvalid();

        var user = await users.FindByEmailAsync(request.Email!.Trim());
        if (user is null || user.DeletedAt is not null)
        {
            throw new ApiException(ProblemCodes.InvalidCredentials);
        }

        var result = await signIn.CheckPasswordSignInAsync(user, request.Password!, lockoutOnFailure: true);
        if (result.IsLockedOut)
        {
            throw new ApiException(ProblemCodes.AccountLocked, "Too many failed sign-ins. Try again in 15 minutes.");
        }

        if (!result.Succeeded)
        {
            throw new ApiException(ProblemCodes.InvalidCredentials);
        }

        await signIn.SignInAsync(user, isPersistent: true);
        await carts.MergeGuestIntoAsync(user.Id);
        return Results.Ok(await ToDto(users, user));
    }

    private static async Task<IResult> Logout(SignInManager<AppUser> signIn)
    {
        await signIn.SignOutAsync();
        return Results.NoContent();
    }

    private static async Task<IResult> Me(HttpContext http, UserManager<AppUser> users)
    {
        var user = http.User.Identity?.IsAuthenticated == true ? await users.GetUserAsync(http.User) : null;
        return user is null ? new ApiProblem(ProblemCodes.Unauthorized) : Results.Ok(await ToDto(users, user));
    }
}
