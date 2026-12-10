using Microsoft.EntityFrameworkCore;
using Store.Api.Data;
using Store.Api.Domain;
using Store.Api.Features.Catalog;
using Store.Api.Infrastructure;

namespace Store.Api.Features.Wishlist;

public interface IWishlistService
{
    Task<IReadOnlyList<ProductCardDto>> ListAsync(Guid userId, CancellationToken ct);

    Task<IReadOnlyList<Guid>> IdsAsync(Guid userId, CancellationToken ct);

    Task AddAsync(Guid userId, Guid productId, CancellationToken ct);

    Task RemoveAsync(Guid userId, Guid productId, CancellationToken ct);
}

public sealed class WishlistService(StoreDbContext db) : IWishlistService
{
    public const int Limit = 100;

    public async Task<IReadOnlyList<ProductCardDto>> ListAsync(Guid userId, CancellationToken ct)
    {
        var ids = await db.WishlistItems.AsNoTracking().Where(w => w.UserId == userId)
            .OrderByDescending(w => w.CreatedAt).ThenByDescending(w => w.ProductId).Select(w => w.ProductId).ToListAsync(ct);
        return await ProductCards.LoadAsync(db, ids, ct);
    }

    public async Task<IReadOnlyList<Guid>> IdsAsync(Guid userId, CancellationToken ct) =>
        await db.WishlistItems.AsNoTracking().Where(w => w.UserId == userId)
            .OrderByDescending(w => w.CreatedAt).ThenByDescending(w => w.ProductId).Select(w => w.ProductId).ToListAsync(ct);

    public async Task AddAsync(Guid userId, Guid productId, CancellationToken ct)
    {
        if (!await db.Products.AsNoTracking().AnyAsync(p => p.Id == productId && p.Status == ProductStatus.Active, ct))
        {
            throw new ApiException(ProblemCodes.NotFound, "That product does not exist.");
        }

        await using var tx = await db.Database.BeginTransactionAsync(ct);
        // Serialise per user so two parallel adds cannot both slip under the cap.
        await db.Database.ExecuteSqlInterpolatedAsync($"SELECT pg_advisory_xact_lock(hashtextextended({"wishlist:" + userId}, 0))", ct);
        if (await db.WishlistItems.AnyAsync(w => w.UserId == userId && w.ProductId == productId, ct))
        {
            return;
        }

        if (await db.WishlistItems.CountAsync(w => w.UserId == userId, ct) >= Limit)
        {
            throw new ApiException(ProblemCodes.WishlistLimit, $"Your wishlist holds at most {Limit} products.");
        }

        await db.Database.ExecuteSqlInterpolatedAsync(
            $"INSERT INTO wishlist_items (user_id, product_id, created_at) VALUES ({userId}, {productId}, now()) ON CONFLICT DO NOTHING", ct);
        await tx.CommitAsync(ct);
    }

    public async Task RemoveAsync(Guid userId, Guid productId, CancellationToken ct) =>
        await db.WishlistItems.Where(w => w.UserId == userId && w.ProductId == productId).ExecuteDeleteAsync(ct);
}
