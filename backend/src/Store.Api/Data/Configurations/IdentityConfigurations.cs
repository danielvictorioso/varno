using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using Store.Api.Domain;

namespace Store.Api.Data.Configurations;

public class AppUserConfiguration : IEntityTypeConfiguration<AppUser>
{
    public void Configure(EntityTypeBuilder<AppUser> b)
    {
        b.Property(u => u.Id).ValueGeneratedNever();
        b.Property(u => u.DisplayName).HasMaxLength(80).IsRequired();
        b.Property(u => u.CreatedAt).HasDefaultValueSql("now()");
        b.Property(u => u.PrefNewsletter).HasDefaultValue(false).ValueGeneratedNever();
        b.Property(u => u.PrefNewArrivals).HasDefaultValue(false).ValueGeneratedNever();
        b.Property(u => u.PrefReviewReminders).HasDefaultValue(true).ValueGeneratedNever();
        b.HasIndex(u => u.DeletedAt).HasFilter("deleted_at is not null").HasDatabaseName("ix_users_deleted_at");
        // Identity creates a non-unique EmailIndex; the contract requires unique.
        b.HasIndex(u => u.NormalizedEmail).HasDatabaseName("ix_users_normalized_email").IsUnique();
    }
}

public class AppRoleConfiguration : IEntityTypeConfiguration<AppRole>
{
    public void Configure(EntityTypeBuilder<AppRole> b) => b.Property(r => r.Id).ValueGeneratedNever();
}
