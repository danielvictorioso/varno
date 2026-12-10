using System.Text.RegularExpressions;
using Microsoft.EntityFrameworkCore;
using Store.Api.Data;
using Store.Api.Domain;
using Store.Api.Features.Catalog;
using Store.Api.Infrastructure;

namespace Store.Api.Features.Collections;

public interface ICollectionService
{
    Task<IReadOnlyList<CollectionCardDto>> ListPublishedAsync(CancellationToken ct);

    Task<CollectionDto> GetPublishedAsync(string slug, CancellationToken ct);

    Task<IReadOnlyList<AdminCollectionDto>> AdminListAsync(CancellationToken ct);

    Task<AdminCollectionDto> AdminGetAsync(Guid id, CancellationToken ct);

    Task<AdminCollectionDto> CreateAsync(AdminCollectionRequest request, CancellationToken ct);

    Task<AdminCollectionDto> ReplaceAsync(Guid id, AdminCollectionRequest request, CancellationToken ct);

    Task DeleteAsync(Guid id, CancellationToken ct);

    Task<IReadOnlyList<FeaturedCardDto>> GetFeaturedAsync(CancellationToken ct);

    Task<FeaturedDto> SetFeaturedAsync(FeaturedRequest request, CancellationToken ct);
}

public sealed partial class CollectionService(StoreDbContext db, IAuditLog audit) : ICollectionService
{
    private const int MaxFeatured = 12;
    private static readonly string[] Statuses = [CollectionStatus.Draft, CollectionStatus.Published];

    [GeneratedRegex("^[a-z0-9]+(-[a-z0-9]+)*$")]
    private static partial Regex SlugPattern();

    public async Task<IReadOnlyList<CollectionCardDto>> ListPublishedAsync(CancellationToken ct)
    {
        var rows = await db.Collections.AsNoTracking()
            .Where(c => c.Status == CollectionStatus.Published)
            .OrderBy(c => c.SortOrder).ThenBy(c => c.Slug)
            .Select(c => new
            {
                c.Slug,
                c.Title,
                c.Dek,
                c.HeroProductId,
                Ids = c.Products.Where(cp => cp.Product.Status == ProductStatus.Active).OrderBy(cp => cp.Position).Select(cp => cp.ProductId).ToList(),
            }).ToListAsync(ct);

        var cards = new List<CollectionCardDto>(rows.Count);
        foreach (var r in rows)
        {
            cards.Add(new CollectionCardDto(r.Slug, r.Title, r.Dek, await HeroImageAsync(r.HeroProductId, r.Ids, ct), r.Ids.Count));
        }

        return cards;
    }

    public async Task<CollectionDto> GetPublishedAsync(string slug, CancellationToken ct)
    {
        var c = await db.Collections.AsNoTracking()
            .Where(x => x.Slug == slug && x.Status == CollectionStatus.Published)
            .Select(x => new
            {
                x.Slug,
                x.Title,
                x.Dek,
                x.Story,
                x.HeroProductId,
                Ids = x.Products.OrderBy(cp => cp.Position).Select(cp => cp.ProductId).ToList(),
            }).FirstOrDefaultAsync(ct)
            ?? throw new ApiException(ProblemCodes.NotFound, "That collection does not exist.");

        var products = await ProductCards.LoadAsync(db, c.Ids, ct);
        var hero = await HeroImageAsync(c.HeroProductId, products.Select(p => p.Id).ToList(), ct);
        var story = c.Story.Replace("\r\n", "\n", StringComparison.Ordinal)
            .Split("\n\n", StringSplitOptions.TrimEntries | StringSplitOptions.RemoveEmptyEntries);
        return new CollectionDto(c.Slug, c.Title, c.Dek, hero, products.Count, story, products);
    }

    private async Task<ImageDto?> HeroImageAsync(Guid? heroId, IReadOnlyList<Guid> productIds, CancellationToken ct)
    {
        var id = heroId ?? productIds.Cast<Guid?>().FirstOrDefault();
        if (id is null)
        {
            return null;
        }

        return await db.ProductImages.AsNoTracking().Where(i => i.ProductId == id).OrderBy(i => i.Position)
            .Select(i => new ImageDto(i.Url, i.Alt, i.VariantId)).FirstOrDefaultAsync(ct);
    }

    public async Task<IReadOnlyList<AdminCollectionDto>> AdminListAsync(CancellationToken ct)
    {
        var rows = await db.Collections.AsNoTracking().OrderBy(c => c.SortOrder).ThenBy(c => c.Slug).ToListAsync(ct);
        var links = await db.CollectionProducts.AsNoTracking().OrderBy(cp => cp.Position).ToListAsync(ct);
        return rows.Select(c => ToDto(c, links.Where(l => l.CollectionId == c.Id).Select(l => l.ProductId).ToList())).ToList();
    }

    public async Task<AdminCollectionDto> AdminGetAsync(Guid id, CancellationToken ct)
    {
        var c = await db.Collections.AsNoTracking().FirstOrDefaultAsync(x => x.Id == id, ct) ?? throw NotFound();
        return ToDto(c, await ProductIdsAsync(id, ct));
    }

    public async Task<AdminCollectionDto> CreateAsync(AdminCollectionRequest request, CancellationToken ct)
    {
        await ValidateAsync(request, null, ct);
        var c = new Collection();
        Apply(c, request);
        var ids = request.ProductIds ?? [];

        await using var tx = await db.Database.BeginTransactionAsync(ct);
        db.Collections.Add(c);
        await db.SaveChangesAsync(ct);
        AddLinks(c.Id, ids);
        await db.SaveChangesAsync(ct);
        await audit.WriteAsync("collection.create", "collection", c.Id.ToString(), $"Collection {c.Slug} created ({c.Status}, {ids.Count} products)",
            Snapshot(null, c, null, ids), ct);
        await tx.CommitAsync(ct);
        return ToDto(c, ids);
    }

    public async Task<AdminCollectionDto> ReplaceAsync(Guid id, AdminCollectionRequest request, CancellationToken ct)
    {
        await ValidateAsync(request, id, ct);
        var ids = request.ProductIds ?? [];

        await using var tx = await db.Database.BeginTransactionAsync(ct);
        var c = await db.Collections.FirstOrDefaultAsync(x => x.Id == id, ct) ?? throw NotFound();
        var beforeIds = await ProductIdsAsync(id, ct);
        var before = new Collection { Slug = c.Slug, Title = c.Title, Dek = c.Dek, Story = c.Story, HeroProductId = c.HeroProductId, Status = c.Status, SortOrder = c.SortOrder };
        Apply(c, request);
        c.UpdatedAt = DateTimeOffset.UtcNow;
        await db.CollectionProducts.Where(cp => cp.CollectionId == id).ExecuteDeleteAsync(ct);
        AddLinks(id, ids);
        await db.SaveChangesAsync(ct);
        var changes = Snapshot(before, c, beforeIds, ids);
        await audit.WriteAsync("collection.update", "collection", id.ToString(), $"Collection {c.Slug} updated", changes, ct);
        await tx.CommitAsync(ct);
        return ToDto(c, ids);
    }

    public async Task DeleteAsync(Guid id, CancellationToken ct)
    {
        await using var tx = await db.Database.BeginTransactionAsync(ct);
        var c = await db.Collections.AsNoTracking().FirstOrDefaultAsync(x => x.Id == id, ct) ?? throw NotFound();
        await db.Collections.Where(x => x.Id == id).ExecuteDeleteAsync(ct);
        await audit.WriteAsync("collection.delete", "collection", id.ToString(), $"Collection {c.Slug} deleted",
            new Dictionary<string, object?[]> { ["slug"] = [c.Slug, null], ["status"] = [c.Status, null] }, ct);
        await tx.CommitAsync(ct);
    }

    public async Task<IReadOnlyList<FeaturedCardDto>> GetFeaturedAsync(CancellationToken ct)
    {
        var rows = await db.Products.AsNoTracking().AsSplitQuery()
            .Where(p => p.FeaturedRank != null)
            .Include(p => p.Category)
            .Include(p => p.Variants.Where(v => v.IsActive).OrderBy(v => v.Position))
            .Include(p => p.Images.OrderBy(i => i.Position))
            .OrderBy(p => p.FeaturedRank).ThenBy(p => p.Id)
            .ToListAsync(ct);
        return rows.Select(p =>
        {
            var c = ProductCards.Card(p);
            return new FeaturedCardDto(c.Id, c.Slug, c.Name, c.Tagline, c.Kind, c.Category, c.FromPriceCents, c.CompareAtCents, c.Image, c.RatingAvg, c.RatingCount, c.InStock,
                p.Status, p.FeaturedRank!.Value);
        }).ToList();
    }

    public async Task<FeaturedDto> SetFeaturedAsync(FeaturedRequest request, CancellationToken ct)
    {
        var ids = request.ProductIds ?? [];
        var v = new Validator()
            .Require(request.ProductIds is not null, "productIds", "is required")
            .Require(ids.Count <= MaxFeatured, "productIds", $"must list at most {MaxFeatured} products")
            .Require(ids.Distinct().Count() == ids.Count, "productIds", "must not repeat a product");
        v.ThrowIfInvalid();
        var existing = await db.Products.AsNoTracking().Where(p => ids.Contains(p.Id)).Select(p => p.Id).ToListAsync(ct);
        new Validator().Require(existing.Count == ids.Count, "productIds", "must all be existing products").ThrowIfInvalid();

        await using var tx = await db.Database.BeginTransactionAsync(ct);
        var before = await db.Products.AsNoTracking().Where(p => p.FeaturedRank != null).OrderBy(p => p.FeaturedRank).Select(p => p.Id).ToListAsync(ct);
        await db.Products.Where(p => p.FeaturedRank != null && !ids.Contains(p.Id)).ExecuteUpdateAsync(s => s.SetProperty(p => p.FeaturedRank, (int?)null), ct);
        for (var i = 0; i < ids.Count; i++)
        {
            var id = ids[i];
            var rank = i + 1;
            await db.Products.Where(p => p.Id == id).ExecuteUpdateAsync(s => s.SetProperty(p => p.FeaturedRank, (int?)rank), ct);
        }

        await audit.WriteAsync("merchandising.featured", "product", "featured", $"Featured products set ({ids.Count})",
            new Dictionary<string, object?[]> { ["productIds"] = [string.Join(",", before), string.Join(",", ids)] }, ct);
        await tx.CommitAsync(ct);
        return new FeaturedDto(ids);
    }

    private static ApiException NotFound() => new(ProblemCodes.NotFound, "That collection does not exist.");

    private async Task<List<Guid>> ProductIdsAsync(Guid id, CancellationToken ct) =>
        await db.CollectionProducts.AsNoTracking().Where(cp => cp.CollectionId == id).OrderBy(cp => cp.Position).Select(cp => cp.ProductId).ToListAsync(ct);

    private void AddLinks(Guid collectionId, IReadOnlyList<Guid> ids)
    {
        for (var i = 0; i < ids.Count; i++)
        {
            db.CollectionProducts.Add(new CollectionProduct { CollectionId = collectionId, ProductId = ids[i], Position = i });
        }
    }

    private static void Apply(Collection c, AdminCollectionRequest r)
    {
        c.Slug = r.Slug!.Trim();
        c.Title = r.Title!.Trim();
        c.Dek = r.Dek!.Trim();
        c.Story = (r.Story ?? string.Empty).Trim();
        c.HeroProductId = r.HeroProductId;
        c.Status = r.Status!;
        c.SortOrder = r.SortOrder ?? 0;
    }

    private static AdminCollectionDto ToDto(Collection c, IReadOnlyList<Guid> ids) =>
        new(c.Id, c.Slug, c.Title, c.Dek, c.Story, c.HeroProductId, c.Status, c.SortOrder, ids, c.CreatedAt, c.UpdatedAt);

    private static Dictionary<string, object?[]> Snapshot(Collection? before, Collection after, IReadOnlyList<Guid>? beforeIds, IReadOnlyList<Guid> afterIds)
    {
        static Dictionary<string, object?> Map(Collection? c, IReadOnlyList<Guid>? ids) => c is null
            ? []
            : new()
            {
                ["slug"] = c.Slug, ["title"] = c.Title, ["dek"] = c.Dek, ["story"] = c.Story, ["heroProductId"] = c.HeroProductId?.ToString(),
                ["status"] = c.Status, ["sortOrder"] = c.SortOrder, ["productIds"] = ids is null ? null : string.Join(",", ids),
            };

        return AuditDiff.Between(Map(before, beforeIds), Map(after, afterIds));
    }

    private async Task ValidateAsync(AdminCollectionRequest r, Guid? selfId, CancellationToken ct)
    {
        var ids = r.ProductIds ?? [];
        var v = new Validator()
            .Require(r.Slug is not null && r.Slug.Trim().Length is >= 3 and <= 80 && SlugPattern().IsMatch(r.Slug.Trim()), "slug", "must be 3-80 characters of a-z, 0-9 and -")
            .Text(r.Title, "title", 1, 80)
            .Text(r.Dek, "dek", 1, 200)
            .Require((r.Story?.Length ?? 0) <= 6000, "story", "must be at most 6000 characters")
            .Require(r.Status is not null && Statuses.Contains(r.Status), "status", "must be draft or published")
            .Require(r.ProductIds is not null, "productIds", "is required")
            .Require(ids.Distinct().Count() == ids.Count, "productIds", "must not repeat a product");
        v.ThrowIfInvalid();

        var existing = await db.Products.AsNoTracking().Where(p => ids.Contains(p.Id)).CountAsync(ct);
        var errors = new Validator().Require(existing == ids.Count, "productIds", "must all be existing products");
        if (r.HeroProductId is { } hero)
        {
            errors.Require(await db.Products.AnyAsync(p => p.Id == hero, ct), "heroProductId", "must be an existing product");
        }

        errors.ThrowIfInvalid();

        var slug = r.Slug!.Trim();
        if (await db.Collections.AnyAsync(c => c.Slug == slug && c.Id != selfId, ct))
        {
            throw new ApiException(ProblemCodes.ValidationFailed, "That slug is already in use.",
                [new ProblemError("slug", "is already used by another collection")], StatusCodes.Status409Conflict);
        }
    }
}
