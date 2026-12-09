using Microsoft.AspNetCore.Identity;
using Store.Api.Domain;

namespace Store.Api.Features.Auth;

/// <summary>Contract policy: 12-128 characters, not all one character class.</summary>
public sealed class PasswordPolicy : IPasswordValidator<AppUser>
{
    public const int Min = 12;
    public const int Max = 128;

    public static string? Check(string? password)
    {
        if (password is null || password.Length < Min || password.Length > Max)
        {
            return $"must be {Min}-{Max} characters";
        }

        var classes = 0;
        classes += password.Any(char.IsLower) ? 1 : 0;
        classes += password.Any(char.IsUpper) ? 1 : 0;
        classes += password.Any(char.IsDigit) ? 1 : 0;
        classes += password.Any(c => !char.IsLetterOrDigit(c)) ? 1 : 0;
        return classes < 2 ? "must mix at least two of lowercase, uppercase, digits and symbols" : null;
    }

    public Task<IdentityResult> ValidateAsync(UserManager<AppUser> manager, AppUser user, string? password)
    {
        var problem = Check(password);
        return Task.FromResult(problem is null
            ? IdentityResult.Success
            : IdentityResult.Failed(new IdentityError { Code = "PasswordPolicy", Description = "Password " + problem }));
    }
}
