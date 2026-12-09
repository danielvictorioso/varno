namespace Store.Api.Features.Account;

public sealed record PreferencesDto(bool Newsletter, bool NewArrivals, bool ReviewReminders);

public sealed record ProfileDto(
    Guid Id, string Email, string DisplayName, string[] Roles, DateTimeOffset CreatedAt, PreferencesDto Preferences, string? PendingEmail);

public sealed record PreferencesPatch(bool? Newsletter, bool? NewArrivals, bool? ReviewReminders);

public sealed record UpdateAccountRequest(string? DisplayName, PreferencesPatch? Preferences);

public sealed record ChangeEmailRequest(string? NewEmail, string? CurrentPassword);

public sealed record ConfirmEmailRequest(Guid? UserId, string? NewEmail, string? Token);

public sealed record ChangePasswordRequest(string? CurrentPassword, string? NewPassword);

public sealed record ReauthRequest(string? CurrentPassword);

public sealed record DeleteAccountRequest(string? CurrentPassword, string? Confirm);

public sealed record AddressRequest(
    string? Label, string? FullName, string? Line1, string? Line2, string? City, string? Region, string? PostalCode, string? Country, string? Phone,
    bool? IsDefaultShipping);

public sealed record AddressDto(
    Guid Id, string? Label, string FullName, string Line1, string? Line2, string City, string Region, string PostalCode, string Country, string? Phone,
    bool IsDefaultShipping);
