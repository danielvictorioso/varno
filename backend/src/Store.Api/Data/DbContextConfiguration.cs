using Microsoft.EntityFrameworkCore;

namespace Store.Api.Data;

public static class DbContextConfiguration
{
    public static void Configure(DbContextOptionsBuilder options, string connectionString) =>
        options.UseNpgsql(connectionString).UseSnakeCaseNamingConvention();
}
