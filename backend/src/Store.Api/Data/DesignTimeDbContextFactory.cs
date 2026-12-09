using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Design;

namespace Store.Api.Data;

/// <summary>Used by dotnet-ef and the efbundle; reads ConnectionStrings__Default.</summary>
public class DesignTimeDbContextFactory : IDesignTimeDbContextFactory<StoreDbContext>
{
    public StoreDbContext CreateDbContext(string[] args)
    {
        var connection = Environment.GetEnvironmentVariable("ConnectionStrings__Default")
            ?? "Host=localhost;Port=5432;Database=store;Username=store;Password=change-me-local-only";
        var options = new DbContextOptionsBuilder<StoreDbContext>();
        DbContextConfiguration.Configure(options, connection);
        return new StoreDbContext(options.Options);
    }
}
