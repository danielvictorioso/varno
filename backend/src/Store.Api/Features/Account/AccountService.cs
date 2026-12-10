using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using Store.Api.Data;
using Store.Api.Domain;
using Store.Api.Features.Auth;
using Store.Api.Infrastructure;
using Store.Api.Infrastructure.Email;

namespace Store.Api.Features.Account;

public interface IAccountService
{
    Task<ProfileDto> GetAsync(AppUser user, CancellationToken ct);

    Task<ProfileDto> UpdateAsync(AppUser user, UpdateAccountRequest request, CancellationToken ct);

    Task<ProfileDto> RequestEmailChangeAsync(AppUser user, ChangeEmailRequest request, CancellationToken ct);

    Task<AppUser> ConfirmEmailChangeAsync(ConfirmEmailRequest request, CancellationToken ct);

    Task ChangePasswordAsync(AppUser user, ChangePasswordRequest request, CancellationToken ct);

    Task RevokeSessionsAsync(AppUser user, ReauthRequest request, CancellationToken ct);

    Task DeleteAsync(AppUser user, DeleteAccountRequest request, CancellationToken ct);

    Task<IReadOnlyList<AddressDto>> ListAddressesAsync(Guid userId, CancellationToken ct);

    Task<AddressDto> CreateAddressAsync(Guid userId, AddressRequest request, CancellationToken ct);

    Task<AddressDto> UpdateAddressAsync(Guid userId, Guid id, AddressRequest request, CancellationToken ct);

    Task DeleteAddressAsync(Guid userId, Guid id, CancellationToken ct);
}

public sealed class AccountService(StoreDbContext db, UserManager<AppUser> users, SignInManager<AppUser> signIn, IEmailOutbox outbox) : IAccountService
{
    public const int MaxAddresses = 10;
    private const string TokenProvider = "varno";
    private const string PendingEmailToken = "pending_email";

    public async Task<ProfileDto> GetAsync(AppUser user, CancellationToken ct)
    {
        var pending = await users.GetAuthenticationTokenAsync(user, TokenProvider, PendingEmailToken);
        var roles = (await users.GetRolesAsync(user)).Order().ToArray();
        return new ProfileDto(user.Id, user.Email ?? string.Empty, user.DisplayName, roles, user.CreatedAt,
            new PreferencesDto(user.PrefNewsletter, user.PrefNewArrivals, user.PrefReviewReminders), pending);
    }

    public async Task<ProfileDto> UpdateAsync(AppUser user, UpdateAccountRequest request, CancellationToken ct)
    {
        var v = new Validator();
        if (request.DisplayName is not null)
        {
            v.Text(request.DisplayName, "displayName", 1, 80).NoControlChars(request.DisplayName, "displayName");
        }

        v.ThrowIfInvalid();

        if (request.DisplayName is not null)
        {
            user.DisplayName = request.DisplayName.Trim();
        }

        if (request.Preferences is { } p)
        {
            user.PrefNewsletter = p.Newsletter ?? user.PrefNewsletter;
            user.PrefNewArrivals = p.NewArrivals ?? user.PrefNewArrivals;
            user.PrefReviewReminders = p.ReviewReminders ?? user.PrefReviewReminders;
        }

        var result = await users.UpdateAsync(user);
        Ensure(result);
        return await GetAsync(user, ct);
    }

    public async Task<ProfileDto> RequestEmailChangeAsync(AppUser user, ChangeEmailRequest request, CancellationToken ct)
    {
        new Validator().Email(request.NewEmail, "newEmail").ThrowIfInvalid();
        await Reauth(user, request.CurrentPassword);

        var newEmail = request.NewEmail!.Trim();
        var oldEmail = user.Email ?? string.Empty;
        if (string.Equals(newEmail, oldEmail, StringComparison.OrdinalIgnoreCase))
        {
            throw new ApiException(ProblemCodes.ValidationFailed, "The new email is the same as the current one.", [new ProblemError("newEmail", "must differ from the current email")]);
        }

        var other = await users.FindByEmailAsync(newEmail);
        if (other is not null && other.Id != user.Id)
        {
            throw new ApiException(ProblemCodes.EmailTaken, "An account with this email already exists.", [new ProblemError("newEmail", "is already registered")]);
        }

        var token = await users.GenerateChangeEmailTokenAsync(user, newEmail);
        await using var tx = await db.Database.BeginTransactionAsync(ct);
        Ensure(await users.SetAuthenticationTokenAsync(user, TokenProvider, PendingEmailToken, newEmail));
        await outbox.EmailChangeConfirm(newEmail, user.Id, token, ct);
        await outbox.EmailChangeNotice(oldEmail, newEmail, ct);
        await tx.CommitAsync(ct);
        return await GetAsync(user, ct);
    }

    public async Task<AppUser> ConfirmEmailChangeAsync(ConfirmEmailRequest request, CancellationToken ct)
    {
        if (request.UserId is null || string.IsNullOrWhiteSpace(request.NewEmail) || string.IsNullOrWhiteSpace(request.Token))
        {
            throw new ApiException(ProblemCodes.TokenInvalid);
        }

        var user = await users.FindByIdAsync(request.UserId.Value.ToString());
        if (user is null || user.DeletedAt is not null)
        {
            throw new ApiException(ProblemCodes.TokenInvalid);
        }

        var newEmail = request.NewEmail.Trim();
        // Validate the token first, so a bad token never reveals whether an address is registered.
        if (!await users.VerifyUserTokenAsync(user, users.Options.Tokens.ChangeEmailTokenProvider, "ChangeEmail:" + newEmail, request.Token))
        {
            throw new ApiException(ProblemCodes.TokenInvalid);
        }

        var other = await users.FindByEmailAsync(newEmail);
        if (other is not null && other.Id != user.Id)
        {
            throw new ApiException(ProblemCodes.EmailTaken, "An account with this email already exists.", [new ProblemError("newEmail", "is already registered")]);
        }

        await using var tx = await db.Database.BeginTransactionAsync(ct);
        var changed = await users.ChangeEmailAsync(user, newEmail, request.Token);
        if (!changed.Succeeded)
        {
            throw new ApiException(ProblemCodes.TokenInvalid);
        }

        // Keep the sign-in name equal to the email, as registration does.
        Ensure(await users.SetUserNameAsync(user, newEmail));
        Ensure(await users.RemoveAuthenticationTokenAsync(user, TokenProvider, PendingEmailToken));
        await tx.CommitAsync(ct);
        return user;
    }

    public async Task ChangePasswordAsync(AppUser user, ChangePasswordRequest request, CancellationToken ct)
    {
        var problem = PasswordPolicy.Check(request.NewPassword);
        var v = new Validator().Require(problem is null, "newPassword", problem ?? string.Empty);
        await Reauth(user, request.CurrentPassword);
        v.ThrowIfInvalid();

        await using var tx = await db.Database.BeginTransactionAsync(ct);
        var result = await users.ChangePasswordAsync(user, request.CurrentPassword!, request.NewPassword!);
        if (!result.Succeeded)
        {
            throw new ApiException(ProblemCodes.ValidationFailed, "The password could not be changed.",
                [.. result.Errors.Select(e => new ProblemError("newPassword", e.Description))]);
        }

        await outbox.PasswordChanged(user.Email!, ct);
        await tx.CommitAsync(ct);
    }

    public async Task RevokeSessionsAsync(AppUser user, ReauthRequest request, CancellationToken ct)
    {
        await Reauth(user, request.CurrentPassword);
        Ensure(await users.UpdateSecurityStampAsync(user));
    }

    public async Task DeleteAsync(AppUser user, DeleteAccountRequest request, CancellationToken ct)
    {
        new Validator().Require(request.Confirm == "DELETE", "confirm", "must be DELETE").ThrowIfInvalid();
        await Reauth(user, request.CurrentPassword);

        var roles = await users.GetRolesAsync(user);
        if (roles.Contains(Roles.Admin) && (await users.GetUsersInRoleAsync(Roles.Admin)).All(u => u.Id == user.Id || u.DeletedAt is not null))
        {
            throw new ApiException(ProblemCodes.LastAdmin, "You are the only admin; hand over the role before deleting the account.");
        }

        var oldEmail = user.Email ?? string.Empty;
        var anonymous = $"deleted+{user.Id}@invalid.varno";
        await using var tx = await db.Database.BeginTransactionAsync(ct);

        user.Email = anonymous;
        user.NormalizedEmail = users.NormalizeEmail(anonymous);
        user.UserName = anonymous;
        user.NormalizedUserName = users.NormalizeName(anonymous);
        user.EmailConfirmed = false;
        user.DisplayName = "Former customer";
        user.PhoneNumber = null;
        user.PasswordHash = null;
        user.DeletedAt = DateTimeOffset.UtcNow;
        user.PrefNewsletter = false;
        user.PrefNewArrivals = false;
        user.PrefReviewReminders = false;
        user.SecurityStamp = Guid.NewGuid().ToString("N");
        user.ConcurrencyStamp = Guid.NewGuid().ToString("N");
        await db.SaveChangesAsync(ct);

        await db.Addresses.Where(a => a.UserId == user.Id).ExecuteDeleteAsync(ct);
        await db.WishlistItems.Where(w => w.UserId == user.Id).ExecuteDeleteAsync(ct);
        await db.CartItems.Where(i => i.Cart.UserId == user.Id).ExecuteDeleteAsync(ct);
        await db.Carts.Where(c => c.UserId == user.Id && c.Status == CartStatus.Active).ExecuteDeleteAsync(ct);
        await db.UserTokens.Where(t => t.UserId == user.Id).ExecuteDeleteAsync(ct);
        await db.UserRoles.Where(r => r.UserId == user.Id).ExecuteDeleteAsync(ct);

        await outbox.AccountDeleted(oldEmail, ct);
        await tx.CommitAsync(ct);
    }

    public async Task<IReadOnlyList<AddressDto>> ListAddressesAsync(Guid userId, CancellationToken ct) =>
        await db.Addresses.AsNoTracking().Where(a => a.UserId == userId)
            .OrderByDescending(a => a.IsDefaultShipping).ThenByDescending(a => a.CreatedAt).ThenByDescending(a => a.Id)
            .Select(a => ToDto(a)).ToListAsync(ct);

    public async Task<AddressDto> CreateAddressAsync(Guid userId, AddressRequest request, CancellationToken ct)
    {
        Validate(request);
        await using var tx = await db.Database.BeginTransactionAsync(ct);
        await LockUser(userId, ct);
        if (await db.Addresses.CountAsync(a => a.UserId == userId, ct) >= MaxAddresses)
        {
            throw new ApiException(ProblemCodes.AddressLimit, $"You can save up to {MaxAddresses} addresses.");
        }

        var first = !await db.Addresses.AnyAsync(a => a.UserId == userId, ct);
        var makeDefault = first || request.IsDefaultShipping == true;
        if (makeDefault)
        {
            await ClearDefault(userId, ct);
        }

        var address = new Address { UserId = userId, IsDefaultShipping = makeDefault };
        Apply(address, request);
        db.Addresses.Add(address);
        await db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);
        return ToDto(address);
    }

    public async Task<AddressDto> UpdateAddressAsync(Guid userId, Guid id, AddressRequest request, CancellationToken ct)
    {
        Validate(request);
        await using var tx = await db.Database.BeginTransactionAsync(ct);
        await LockUser(userId, ct);
        var address = await db.Addresses.FirstOrDefaultAsync(a => a.Id == id && a.UserId == userId, ct) ?? throw new ApiException(ProblemCodes.NotFound);

        // A default can only be moved by choosing another default, so one always exists while addresses do.
        if (request.IsDefaultShipping == true && !address.IsDefaultShipping)
        {
            await ClearDefault(userId, ct);
            address.IsDefaultShipping = true;
        }

        Apply(address, request);
        address.UpdatedAt = DateTimeOffset.UtcNow;
        await db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);
        return ToDto(address);
    }

    public async Task DeleteAddressAsync(Guid userId, Guid id, CancellationToken ct)
    {
        await using var tx = await db.Database.BeginTransactionAsync(ct);
        await LockUser(userId, ct);
        var address = await db.Addresses.FirstOrDefaultAsync(a => a.Id == id && a.UserId == userId, ct) ?? throw new ApiException(ProblemCodes.NotFound);
        db.Addresses.Remove(address);
        await db.SaveChangesAsync(ct);

        if (address.IsDefaultShipping)
        {
            var newest = await db.Addresses.Where(a => a.UserId == userId).OrderByDescending(a => a.CreatedAt).ThenByDescending(a => a.Id).FirstOrDefaultAsync(ct);
            if (newest is not null)
            {
                newest.IsDefaultShipping = true;
                await db.SaveChangesAsync(ct);
            }
        }

        await tx.CommitAsync(ct);
    }

    private async Task Reauth(AppUser user, string? password)
    {
        if (string.IsNullOrEmpty(password))
        {
            throw new ApiException(ProblemCodes.ReauthFailed);
        }

        var result = await signIn.CheckPasswordSignInAsync(user, password, lockoutOnFailure: true);
        if (result.IsLockedOut)
        {
            throw new ApiException(ProblemCodes.AccountLocked, "Too many failed attempts. Try again in 15 minutes.");
        }

        if (!result.Succeeded)
        {
            throw new ApiException(ProblemCodes.ReauthFailed);
        }
    }

    private static void Ensure(IdentityResult result)
    {
        if (!result.Succeeded)
        {
            throw new ApiException(ProblemCodes.ValidationFailed, "The change could not be saved.", [.. result.Errors.Select(e => new ProblemError("body", e.Description))]);
        }
    }

    private Task LockUser(Guid userId, CancellationToken ct) =>
        db.Database.ExecuteSqlInterpolatedAsync($"SELECT 1 FROM users WHERE id = {userId} FOR UPDATE", ct);

    private Task ClearDefault(Guid userId, CancellationToken ct) =>
        db.Addresses.Where(a => a.UserId == userId && a.IsDefaultShipping).ExecuteUpdateAsync(s => s.SetProperty(a => a.IsDefaultShipping, false), ct);

    private static void Apply(Address a, AddressRequest r)
    {
        a.Label = string.IsNullOrWhiteSpace(r.Label) ? null : r.Label.Trim();
        a.FullName = r.FullName!.Trim();
        a.Line1 = r.Line1!.Trim();
        a.Line2 = string.IsNullOrWhiteSpace(r.Line2) ? null : r.Line2.Trim();
        a.City = r.City!.Trim();
        a.Region = r.Region!.Trim();
        a.PostalCode = r.PostalCode!.Trim();
        a.Country = r.Country!.Trim().ToUpperInvariant();
        a.Phone = string.IsNullOrWhiteSpace(r.Phone) ? null : r.Phone.Trim();
    }

    private static void Validate(AddressRequest r) =>
        new Validator()
            .Require(string.IsNullOrWhiteSpace(r.Label) || r.Label.Trim().Length <= 40, "label", "must be at most 40 characters")
            .Text(r.FullName, "fullName", 1, 120)
            .Text(r.Line1, "line1", 1, 160)
            .Require(string.IsNullOrWhiteSpace(r.Line2) || r.Line2.Trim().Length <= 160, "line2", "must be at most 160 characters")
            .Text(r.City, "city", 1, 80)
            .Text(r.Region, "region", 1, 80)
            .Text(r.PostalCode, "postalCode", 1, 20)
            .Require(r.Country?.Trim().Length == 2 && r.Country.Trim().All(char.IsLetter), "country", "must be an ISO 3166-1 alpha-2 code")
            .Require(string.IsNullOrWhiteSpace(r.Phone) || r.Phone.Trim().Length <= 30, "phone", "must be at most 30 characters")
            .ThrowIfInvalid();

    private static AddressDto ToDto(Address a) =>
        new(a.Id, a.Label, a.FullName, a.Line1, a.Line2, a.City, a.Region, a.PostalCode, a.Country, a.Phone, a.IsDefaultShipping);
}
