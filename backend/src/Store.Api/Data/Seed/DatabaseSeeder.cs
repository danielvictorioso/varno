using System.Text.Json;
using System.Text.Json.Nodes;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using Store.Api.Domain;

namespace Store.Api.Data.Seed;

/// <summary>Idempotent dev and E2E seed: roles, users, categories, products. Safe to run on every startup.</summary>
public static class DatabaseSeeder
{
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);

    public static async Task RunAsync(IServiceProvider services, IConfiguration config, CancellationToken ct = default)
    {
        var db = services.GetRequiredService<StoreDbContext>();
        var logger = services.GetRequiredService<ILoggerFactory>().CreateLogger("Seed");

        await SeedRolesAsync(services);
        await SeedUserAsync(services, logger, config["Seed:AdminEmail"], config["Seed:AdminPassword"], "Admin", Roles.Admin);
        await SeedUserAsync(services, logger, config["Seed:StaffEmail"], config["Seed:StaffPassword"], "Staff", Roles.Staff);
        await SeedUserAsync(services, logger, config["Seed:CustomerEmail"], config["Seed:CustomerPassword"], "Customer", Roles.Customer);
        await SeedCatalogAsync(db, ct);
        if (config.GetValue("Seed:DemoHistory", true))
        {
            await DemoHistorySeeder.RunAsync(services, config, logger, ct);
        }

        logger.LogInformation("Seed complete");
    }

    private static async Task SeedRolesAsync(IServiceProvider services)
    {
        var roles = services.GetRequiredService<RoleManager<AppRole>>();
        foreach (var name in new[] { Roles.Customer, Roles.Staff, Roles.Admin })
        {
            if (!await roles.RoleExistsAsync(name))
            {
                Ensure(await roles.CreateAsync(new AppRole(name)));
            }
        }
    }

    private static async Task SeedUserAsync(IServiceProvider services, ILogger logger, string? email, string? password, string displayName, string role)
    {
        if (string.IsNullOrWhiteSpace(email) || string.IsNullOrWhiteSpace(password))
        {
            logger.LogWarning("Seed user for role {Role} skipped: email or password not configured", role);
            return;
        }

        var users = services.GetRequiredService<UserManager<AppUser>>();
        var user = await users.FindByEmailAsync(email);
        if (user is null)
        {
            user = new AppUser { UserName = email, Email = email, EmailConfirmed = true, DisplayName = displayName };
            Ensure(await users.CreateAsync(user, password));
        }

        if (!await users.IsInRoleAsync(user, role))
        {
            Ensure(await users.AddToRoleAsync(user, role));
        }
    }

    private static void Ensure(IdentityResult result)
    {
        if (!result.Succeeded)
        {
            throw new InvalidOperationException("Seed failed: " + string.Join("; ", result.Errors.Select(e => e.Description)));
        }
    }

    private static async Task SeedCatalogAsync(StoreDbContext db, CancellationToken ct)
    {
        var categories = await db.Categories.ToDictionaryAsync(c => c.Slug, ct);
        var wanted = new (string Slug, string Name, int Order)[]
        {
            ("watches", "Watches", 1),
            ("straps", "Straps", 2),
            ("cases-leather", "Cases & leather", 3),
        };
        foreach (var (slug, name, order) in wanted)
        {
            if (!categories.ContainsKey(slug))
            {
                var category = new Category { Slug = slug, Name = name, SortOrder = order };
                db.Categories.Add(category);
                categories[slug] = category;
            }
        }

        // The first Vesper copy promised a calendar window the watch does not have; fix existing databases without touching an edited description.
        const string legacyMoonphase = "A moonphase complication with an aventurine-style night sky disc and a calendar window. Unhurried, a little romantic.";
        var moonphase = CatalogData.Products.First(p => p.Slug == "vesper-moonphase").Description;
        await db.Products.Where(p => p.Slug == "vesper-moonphase" && p.Description == legacyMoonphase)
            .ExecuteUpdateAsync(s => s.SetProperty(p => p.Description, moonphase), ct);

        var existing = (await db.Products.Select(p => p.Slug).ToListAsync(ct)).ToHashSet();
        foreach (var seed in CatalogData.Products.Where(p => !existing.Contains(p.Slug)))
        {
            var product = new Product
            {
                Slug = seed.Slug,
                Name = seed.Name,
                Tagline = seed.Tagline,
                Description = seed.Description,
                Category = categories[seed.Category],
                Kind = seed.Kind,
                Specs = JsonSerializer.Serialize(seed.Specs, Json),
                Model = JsonSerializer.Serialize(seed.Model, Json),
                Status = ProductStatus.Active,
                FeaturedRank = seed.FeaturedRank,
            };
            var position = 0;
            foreach (var v in seed.Variants)
            {
                var variant = new ProductVariant
                {
                    Sku = v.Sku,
                    Name = v.Name,
                    Options = JsonSerializer.Serialize(v.Options, Json),
                    PriceCents = v.PriceCents,
                    CompareAtCents = v.CompareAtCents,
                    StockOnHand = v.Stock,
                    Position = position,
                    IsActive = true,
                };
                product.Variants.Add(variant);
                product.Images.Add(new ProductImage
                {
                    Variant = variant,
                    Url = $"/renders/{v.Sku}.webp",
                    Alt = $"{seed.Name} in {v.Name}, front view",
                    Position = position,
                });
                position++;
            }

            db.Products.Add(product);
        }

        await BackfillFitSpecsAsync(db, ct);
        await BackfillComplicationsAsync(db, ct);
        await db.SaveChangesAsync(ct);
        await SeedCollectionsAsync(db, ct);
    }

    /// <summary>Databases seeded before Sprint 3 lack lugWidthMm and widthMm on the original products; add them without touching other spec keys.</summary>
    private static async Task BackfillFitSpecsAsync(StoreDbContext db, CancellationToken ct)
    {
        var seeds = CatalogData.Products.ToDictionary(p => p.Slug);
        var slugs = seeds.Keys.ToArray();
        var rows = await db.Products.Where(p => slugs.Contains(p.Slug) &&(p.Kind == "watch" || p.Kind == "strap")).ToListAsync(ct);
        foreach (var product in rows)
        {
            var key = product.Kind == "watch" ? "lugWidthMm" : "widthMm";
            var specs = JsonNode.Parse(product.Specs) as JsonObject ?? [];
            if (specs.ContainsKey(key))
            {
                continue;
            }

            var wanted = JsonSerializer.SerializeToNode(seeds[product.Slug].Specs, Json) as JsonObject;
            if (wanted?[key] is { } value)
            {
                specs[key] = value.DeepClone();
                product.Specs = specs.ToJsonString(Json);
            }
        }
    }

    /// <summary>Databases seeded before the complications ticket lack the model's complication and registers; add them without touching other model keys.</summary>
    private static async Task BackfillComplicationsAsync(StoreDbContext db, CancellationToken ct)
    {
        var seeds = CatalogData.Products.ToDictionary(p => p.Slug);
        var slugs = seeds.Keys.ToArray();
        var rows = await db.Products.Where(p => slugs.Contains(p.Slug) && p.Kind == "watch").ToListAsync(ct);
        foreach (var product in rows)
        {
            var wanted = JsonSerializer.SerializeToNode(seeds[product.Slug].Model, Json) as JsonObject;
            if (wanted?["complication"] is null)
            {
                continue;
            }

            var model = JsonNode.Parse(product.Model) as JsonObject ?? [];
            var changed = false;
            foreach (var key in new[] { "complication", "registers" })
            {
                if (wanted[key] is { } value && !model.ContainsKey(key))
                {
                    model[key] = value.DeepClone();
                    changed = true;
                }
            }

            if (changed)
            {
                product.Model = model.ToJsonString(Json);
            }
        }
    }

    private static async Task SeedCollectionsAsync(StoreDbContext db, CancellationToken ct)
    {
        var have = (await db.Collections.Select(c => c.Slug).ToListAsync(ct)).ToHashSet();
        var products = await db.Products.ToDictionaryAsync(p => p.Slug, p => p.Id, ct);
        foreach (var seed in CatalogData.Collections.Where(c => !have.Contains(c.Slug)))
        {
            var collection = new Collection
            {
                Slug = seed.Slug,
                Title = seed.Title,
                Dek = seed.Dek,
                Story = string.Join("\n\n", seed.Story),
                HeroProductId = products[seed.HeroSlug],
                Status = CollectionStatus.Published,
                SortOrder = seed.SortOrder,
            };
            var position = 0;
            foreach (var slug in seed.ProductSlugs)
            {
                collection.Products.Add(new CollectionProduct { ProductId = products[slug], Position = position++ });
            }

            db.Collections.Add(collection);
        }

        await db.SaveChangesAsync(ct);
    }
}
