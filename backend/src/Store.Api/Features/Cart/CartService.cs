using System.Security.Claims;
using Microsoft.EntityFrameworkCore;
using Store.Api.Data;
using Store.Api.Domain;
using Store.Api.Infrastructure;

namespace Store.Api.Features.Cart;

public interface ICartService
{
    /// <summary>The signed-in user's active cart, else the cookie cart, else a new guest cart (cookie set).</summary>
    Task<Domain.Cart> GetOrCreateAsync(CancellationToken ct = default);

    Task<CartDto> GetAsync(CancellationToken ct = default);

    Task<CartDto> AddAsync(Guid variantId, int quantity, CancellationToken ct = default);

    Task<CartDto> UpdateAsync(Guid lineId, int quantity, CancellationToken ct = default);

    Task<CartDto> RemoveAsync(Guid lineId, CancellationToken ct = default);

    /// <summary>Folds the cookie guest cart into the user's cart (sums capped at 10 per line, 20 lines).</summary>
    Task MergeGuestIntoAsync(Guid userId, CancellationToken ct = default);
}

public sealed class CartService(StoreDbContext db, IHttpContextAccessor accessor, IHostEnvironment env) : ICartService
{
    public const string CookieName = "cart_token";
    public const int MaxQuantity = 10;
    public const int MaxLines = 20;
    public const int FreeShippingThresholdCents = 25000;

    private HttpContext Http => accessor.HttpContext ?? throw new InvalidOperationException("No HTTP context.");

    private Guid? CurrentUserId =>
        Guid.TryParse(Http.User.FindFirstValue(ClaimTypes.NameIdentifier), out var id) ? id : null;

    public async Task<Domain.Cart> GetOrCreateAsync(CancellationToken ct = default)
    {
        if (CurrentUserId is { } userId)
        {
            return await UserCartAsync(userId, ct);
        }

        var token = Http.Request.Cookies[CookieName];
        if (!string.IsNullOrEmpty(token) && token.Length <= 64)
        {
            var cart = await db.Carts.Include(c => c.Items)
                .FirstOrDefaultAsync(c => c.Token == token && c.UserId == null && c.Status == CartStatus.Active, ct);
            if (cart is not null)
            {
                return cart;
            }
        }

        var created = new Domain.Cart { Token = Tokens.New() };
        db.Carts.Add(created);
        await db.SaveChangesAsync(ct);
        Http.Response.Cookies.Append(CookieName, created.Token, CookieOptions());
        return created;
    }

    private CookieOptions CookieOptions() => new()
    {
        HttpOnly = true,
        SameSite = SameSiteMode.Lax,
        Secure = !(env.IsDevelopment() || env.IsEnvironment("E2E")),
        MaxAge = TimeSpan.FromDays(60),
        Path = "/",
    };

    private async Task<Domain.Cart> UserCartAsync(Guid userId, CancellationToken ct)
    {
        var cart = await db.Carts.Include(c => c.Items).FirstOrDefaultAsync(c => c.UserId == userId && c.Status == CartStatus.Active, ct);
        if (cart is not null)
        {
            return cart;
        }

        try
        {
            cart = new Domain.Cart { Token = Tokens.New(), UserId = userId };
            db.Carts.Add(cart);
            await db.SaveChangesAsync(ct);
            return cart;
        }
        catch (DbUpdateException)
        {
            db.ChangeTracker.Clear();
            return await db.Carts.Include(c => c.Items).FirstAsync(c => c.UserId == userId && c.Status == CartStatus.Active, ct);
        }
    }

    public async Task<CartDto> GetAsync(CancellationToken ct = default) => await BuildAsync(await GetOrCreateAsync(ct), ct);

    public async Task<CartDto> AddAsync(Guid variantId, int quantity, CancellationToken ct = default)
    {
        if (quantity is < 1 or > MaxQuantity)
        {
            throw new ApiException(ProblemCodes.CartLimit, $"Quantity must be 1-{MaxQuantity}.");
        }

        var cart = await GetOrCreateAsync(ct);
        var variant = await db.ProductVariants.Include(v => v.Product)
            .FirstOrDefaultAsync(v => v.Id == variantId && v.IsActive && v.Product.Status == ProductStatus.Active, ct)
            ?? throw new ApiException(ProblemCodes.NotFound, "That item does not exist.");

        await using var tx = await db.Database.BeginTransactionAsync(ct);
        await LockAsync(cart.Id, ct);
        await db.Entry(cart).Collection(c => c.Items).LoadAsync(ct);

        var line = cart.Items.FirstOrDefault(i => i.VariantId == variantId);
        var total = (line?.Quantity ?? 0) + quantity;
        if (total > MaxQuantity)
        {
            throw new ApiException(ProblemCodes.CartLimit, $"You can have at most {MaxQuantity} of one item.");
        }

        if (line is null && cart.Items.Count >= MaxLines)
        {
            throw new ApiException(ProblemCodes.CartLimit, $"A cart holds at most {MaxLines} different items.");
        }

        EnsureStock(variant, total);
        if (line is null)
        {
            db.CartItems.Add(new CartItem { CartId = cart.Id, VariantId = variantId, Quantity = total, UnitPriceCents = variant.PriceCents });
        }
        else
        {
            line.Quantity = total;
        }

        cart.UpdatedAt = DateTimeOffset.UtcNow;
        await db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);
        return await BuildAsync(cart, ct);
    }

    public async Task<CartDto> UpdateAsync(Guid lineId, int quantity, CancellationToken ct = default)
    {
        if (quantity is < 1 or > MaxQuantity)
        {
            throw new ApiException(ProblemCodes.CartLimit, $"Quantity must be 1-{MaxQuantity}.");
        }

        var cart = await GetOrCreateAsync(ct);
        await using var tx = await db.Database.BeginTransactionAsync(ct);
        await LockAsync(cart.Id, ct);
        var line = await db.CartItems.Include(i => i.Variant).ThenInclude(v => v.Product)
            .FirstOrDefaultAsync(i => i.Id == lineId && i.CartId == cart.Id, ct)
            ?? throw new ApiException(ProblemCodes.NotFound, "That cart line does not exist.");

        if (!line.Variant.IsActive || line.Variant.Product.Status != ProductStatus.Active)
        {
            throw new ApiException(ProblemCodes.NotFound, "That item is no longer available.");
        }

        EnsureStock(line.Variant, quantity);
        line.Quantity = quantity;
        cart.UpdatedAt = DateTimeOffset.UtcNow;
        await db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);
        return await BuildAsync(cart, ct);
    }

    public async Task<CartDto> RemoveAsync(Guid lineId, CancellationToken ct = default)
    {
        var cart = await GetOrCreateAsync(ct);

        // Same per-cart lock as add and update, so a remove can never land between an update's read and its write.
        await using (var tx = await db.Database.BeginTransactionAsync(ct))
        {
            await LockAsync(cart.Id, ct);
            await db.CartItems.Where(i => i.Id == lineId && i.CartId == cart.Id).ExecuteDeleteAsync(ct);
            await tx.CommitAsync(ct);
        }

        db.ChangeTracker.Clear();
        cart = await db.Carts.Include(c => c.Items).FirstAsync(c => c.Id == cart.Id, ct);
        return await BuildAsync(cart, ct);
    }

    public async Task MergeGuestIntoAsync(Guid userId, CancellationToken ct = default)
    {
        var token = Http.Request.Cookies[CookieName];
        if (string.IsNullOrEmpty(token) || token.Length > 64)
        {
            return;
        }

        var guestId = await db.Carts.AsNoTracking()
            .Where(c => c.Token == token && c.UserId == null && c.Status == CartStatus.Active)
            .Select(c => (Guid?)c.Id).FirstOrDefaultAsync(ct);
        if (guestId is null)
        {
            Http.Response.Cookies.Delete(CookieName);
            return;
        }

        var mine = await UserCartAsync(userId, ct);
        await using var tx = await db.Database.BeginTransactionAsync(ct);

        // One conditional flip claims the guest cart: it takes the row lock, so a second concurrent login waits here,
        // re-evaluates the WHERE after the first commits, matches nothing and merges nothing.
        var claimed = await db.Database.ExecuteSqlInterpolatedAsync(
            $"UPDATE carts SET status = 'merged', updated_at = now() WHERE id = {guestId} AND status = 'active' AND user_id IS NULL", ct);
        if (claimed == 0)
        {
            await tx.RollbackAsync(ct);
            Http.Response.Cookies.Delete(CookieName);
            return;
        }

        await LockAsync(mine.Id, ct);
        await db.Entry(mine).Collection(c => c.Items).LoadAsync(ct);
        var guestItems = await db.CartItems.AsNoTracking().Where(i => i.CartId == guestId).ToListAsync(ct);

        var guestVariantIds = guestItems.Select(i => i.VariantId).ToList();
        var activeVariants = (await db.ProductVariants
            .Where(v => guestVariantIds.Contains(v.Id) && v.IsActive && v.Product.Status == ProductStatus.Active)
            .Select(v => v.Id).ToListAsync(ct)).ToHashSet();

        foreach (var item in guestItems.OrderBy(i => i.AddedAt))
        {
            if (!activeVariants.Contains(item.VariantId))
            {
                continue;
            }

            var existing = mine.Items.FirstOrDefault(i => i.VariantId == item.VariantId);
            if (existing is not null)
            {
                existing.Quantity = Math.Min(MaxQuantity, existing.Quantity + item.Quantity);
            }
            else if (mine.Items.Count < MaxLines)
            {
                var added = new CartItem { CartId = mine.Id, VariantId = item.VariantId, Quantity = Math.Min(MaxQuantity, item.Quantity), UnitPriceCents = item.UnitPriceCents };
                mine.Items.Add(added);
            }
        }

        mine.UpdatedAt = DateTimeOffset.UtcNow;
        await db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);
        Http.Response.Cookies.Delete(CookieName);
    }

    private Task LockAsync(Guid cartId, CancellationToken ct) =>
        db.Database.ExecuteSqlInterpolatedAsync($"SELECT 1 FROM carts WHERE id = {cartId} FOR UPDATE", ct);

    private static void EnsureStock(ProductVariant variant, int wanted)
    {
        var available = Math.Max(0, variant.StockOnHand - variant.StockReserved);
        if (wanted > available)
        {
            throw new ApiException(ProblemCodes.OutOfStock, "Not enough stock for that quantity.",
                [new ProblemError(variant.Id.ToString(), $"only {available} available", available)]);
        }
    }

    private async Task<CartDto> BuildAsync(Domain.Cart cart, CancellationToken ct)
    {
        var items = await db.CartItems.AsNoTracking().Where(i => i.CartId == cart.Id)
            .OrderBy(i => i.AddedAt).ThenBy(i => i.Id)
            .Select(i => new
            {
                i.Id, i.VariantId, i.Quantity, i.UnitPriceCents,
                ProductSlug = i.Variant.Product.Slug,
                ProductName = i.Variant.Product.Name,
                VariantName = i.Variant.Name,
                Current = i.Variant.PriceCents,
                Available = i.Variant.StockOnHand - i.Variant.StockReserved,
                Image = i.Variant.Product.Images
                    .OrderByDescending(img => img.VariantId == i.VariantId).ThenBy(img => img.Position)
                    .Select(img => new { img.Url, img.Alt, img.VariantId }).FirstOrDefault(),
            }).ToListAsync(ct);

        var lines = items.Select(i => new CartLineDto(
            i.Id, i.VariantId, i.ProductSlug, i.ProductName, i.VariantName,
            i.Image is null ? null : new ImageDto(i.Image.Url, i.Image.Alt, i.Image.VariantId),
            i.UnitPriceCents, i.Current, i.Quantity, Math.Max(0, i.Available), i.UnitPriceCents * i.Quantity)).ToList();
        return new CartDto(cart.Id, lines, lines.Sum(l => l.Quantity), lines.Sum(l => l.LineTotalCents), FreeShippingThresholdCents);
    }
}
