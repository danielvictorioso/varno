using Microsoft.AspNetCore.Identity;

namespace Store.Api.Domain;

public class AppUser : IdentityUser<Guid>
{
    public AppUser() => Id = Guid.CreateVersion7();

    public string DisplayName { get; set; } = string.Empty;
    public DateTimeOffset CreatedAt { get; set; } = DateTimeOffset.UtcNow;
}

public class AppRole : IdentityRole<Guid>
{
    public AppRole() => Id = Guid.CreateVersion7();

    public AppRole(string name) : this() => (Name, NormalizedName) = (name, name.ToUpperInvariant());
}

public static class Roles
{
    public const string Customer = "customer";
    public const string Admin = "admin";
}
