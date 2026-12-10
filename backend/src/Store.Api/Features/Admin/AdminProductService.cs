using System.Globalization;
using System.Text.Json;
using System.Text.RegularExpressions;
using Microsoft.EntityFrameworkCore;
using Npgsql;
using Store.Api.Data;
using Store.Api.Domain;
using Store.Api.Features.Catalog;
using Store.Api.Infrastructure;

namespace Store.Api.Features.Admin;

public interface IAdminProductService
{
    Task<Page<AdminProductCardDto>> ListAsync(string? q, string? status, string? cursor, int? limit, CancellationToken ct);

    Task<AdminProductWrite> GetAsync(Guid id, CancellationToken ct);

    Task<AdminProductWrite> CreateAsync(AdminProductRequest request, CancellationToken ct);

    /// <summary>Full replace under the product row lock; <paramref name="ifMatch"/> is the raw If-Match header.</summary>
    Task<AdminProductWrite> ReplaceAsync(Guid id, string? ifMatch, AdminProductRequest request, CancellationToken ct);

    Task<AdminVariantDto> SetStockAsync(Guid variantId, StockRequest request, CancellationToken ct);
}

public sealed partial class AdminProductService(StoreDbContext db, IAuditLog audit) : IAdminProductService
{
    private const int JsonLimitBytes = 8 * 1024;
    private static readonly string[] Kinds = ["watch", "strap", "case", "leather"];
    private static readonly string[] Statuses = [ProductStatus.Draft, ProductStatus.Active, ProductStatus.Archived];

    [GeneratedRegex("^[a-z0-9-]{3,120}$")]
    private static partial Regex SlugPattern();

    public async Task<Page<AdminProductCardDto>> ListAsync(string? q, string? status, string? cursor, int? limit, CancellationToken ct)
    {
        var take = Cursor.Limit(limit);
        if (status is not null && !Statuses.Contains(status))
        {
            throw new ApiException(ProblemCodes.ValidationFailed, "status is not valid.", [new ProblemError("status", "must be draft, active or archived")]);
        }

        var query = db.Products.AsNoTracking().AsQueryable();
        if (status is not null)
        {
            query = query.Where(p => p.Status == status);
        }

        if (!string.IsNullOrWhiteSpace(q))
        {
            var pattern = "%" + q.Trim().Replace("\\", "\\\\").Replace("%", "\\%").Replace("_", "\\_") + "%";
            query = query.Where(p => EF.Functions.ILike(p.Name, pattern, "\\") || EF.Functions.ILike(p.Slug, pattern, "\\")
                || p.Variants.Any(v => EF.Functions.ILike(v.Sku, pattern, "\\")));
        }

        if (!string.IsNullOrEmpty(cursor))
        {
            var parts = Cursor.Decode(cursor, 2);
            if (!long.TryParse(parts[0], NumberStyles.Integer, CultureInfo.InvariantCulture, out var ticks) || !Guid.TryParse(parts[1], out var id))
            {
                throw new ApiException(ProblemCodes.ValidationFailed, "The cursor is not valid.", [new ProblemError("cursor", "is not valid")]);
            }

            var updated = new DateTimeOffset(ticks, TimeSpan.Zero);
            query = query.Where(p => p.UpdatedAt < updated || (p.UpdatedAt == updated && p.Id.CompareTo(id) > 0));
        }

        var rows = await query.OrderByDescending(p => p.UpdatedAt).ThenBy(p => p.Id).Take(take + 1)
            .Select(p => new
            {
                p.Id, p.Slug, p.Name, p.Tagline, p.Kind, p.Status, p.FeaturedRank, p.RatingAvg, p.RatingCount, p.UpdatedAt,
                CategoryId = p.Category.Id, CategorySlug = p.Category.Slug, CategoryName = p.Category.Name,
                FromPrice = p.Variants.Where(v => v.IsActive).Min(v => (int?)v.PriceCents),
                CompareAt = p.Variants.Where(v => v.IsActive).OrderBy(v => v.PriceCents).ThenBy(v => v.Position).Select(v => v.CompareAtCents).FirstOrDefault(),
                InStock = p.Variants.Any(v => v.IsActive && v.StockOnHand - v.StockReserved > 0),
                VariantCount = p.Variants.Count(),
                StockTotal = p.Variants.Sum(v => (int?)(v.StockOnHand - v.StockReserved)) ?? 0,
                Image = p.Images.OrderBy(i => i.Position).Select(i => new { i.Url, i.Alt, i.VariantId }).FirstOrDefault(),
            }).ToListAsync(ct);

        var items = rows.Take(take).Select(r => new AdminProductCardDto(
            r.Id, r.Slug, r.Name, r.Tagline, r.Kind, new CategoryDto(r.CategoryId, r.CategorySlug, r.CategoryName),
            r.FromPrice ?? 0, r.CompareAt,
            r.Image is null ? null : new ImageDto(r.Image.Url, r.Image.Alt, r.Image.VariantId),
            r.RatingAvg, r.RatingCount, r.InStock, r.Status, r.VariantCount, r.StockTotal, r.FeaturedRank)).ToList();
        string? next = null;
        if (rows.Count > take)
        {
            var last = rows[take - 1];
            next = Cursor.Encode(last.UpdatedAt.UtcTicks.ToString(CultureInfo.InvariantCulture), last.Id.ToString());
        }

        return new Page<AdminProductCardDto>(items, next);
    }

    public async Task<AdminProductWrite> GetAsync(Guid id, CancellationToken ct)
    {
        var p = await db.Products.AsNoTracking().AsSplitQuery()
            .Include(x => x.Category).Include(x => x.Variants.OrderBy(v => v.Position)).Include(x => x.Images.OrderBy(i => i.Position))
            .FirstOrDefaultAsync(x => x.Id == id, ct)
            ?? throw new ApiException(ProblemCodes.NotFound, "That product does not exist.");
        var etag = await ETagAsync(id, ct) ?? throw new ApiException(ProblemCodes.NotFound, "That product does not exist.");
        return new AdminProductWrite(ToDetail(p), etag);
    }

    private async Task<string?> ETagAsync(Guid id, CancellationToken ct)
    {
        var xmin = await db.Database.SqlQuery<long>($"SELECT xmin::text::bigint AS \"Value\" FROM products WHERE id = {id}").ToListAsync(ct);
        return xmin.Count == 0 ? null : $"\"{xmin[0].ToString(CultureInfo.InvariantCulture)}\"";
    }

    private static AdminProductDetailDto ToDetail(Product p)
    {
        var skuById = p.Variants.ToDictionary(v => v.Id, v => v.Sku);
        var variants = p.Variants.OrderBy(v => v.Position).Select(v => new AdminVariantDto(
            v.Id, v.Sku, v.Name, JsonDocs.Parse(v.Options), v.PriceCents, v.CompareAtCents,
            Math.Max(0, v.StockOnHand - v.StockReserved), v.IsActive, v.StockOnHand, v.StockReserved, v.Position)).ToList();
        var images = p.Images.OrderBy(i => i.Position).Select(i =>
            new AdminImageDto(i.Url, i.Alt, i.VariantId, i.VariantId is { } vid ? skuById.GetValueOrDefault(vid) : null)).ToList();
        var active = p.Variants.Where(v => v.IsActive).ToList();
        var cheapest = active.OrderBy(v => v.PriceCents).ThenBy(v => v.Position).FirstOrDefault();
        return new AdminProductDetailDto(
            p.Id, p.Slug, p.Name, p.Tagline, p.Kind, new CategoryDto(p.Category.Id, p.Category.Slug, p.Category.Name),
            cheapest?.PriceCents ?? 0, cheapest?.CompareAtCents,
            images.Count > 0 ? new ImageDto(images[0].Url, images[0].Alt, images[0].VariantId) : null,
            p.RatingAvg, p.RatingCount, active.Any(v => v.StockOnHand - v.StockReserved > 0),
            p.Description, JsonDocs.Parse(p.Specs), JsonDocs.Parse(p.Model), variants, images, p.Status, p.FeaturedRank);
    }

    public async Task<AdminProductWrite> CreateAsync(AdminProductRequest request, CancellationToken ct)
    {
        await ValidateAsync(request, ct);
        var product = new Product();
        Apply(product, request);
        var variantsBySku = new Dictionary<string, ProductVariant>(StringComparer.Ordinal);
        foreach (var v in request.Variants!)
        {
            var variant = NewVariant(v);
            product.Variants.Add(variant);
            variantsBySku[variant.Sku] = variant;
        }

        ReplaceImages(product, request, variantsBySku);
        await CheckDuplicatesAsync(request, null, ct);
        await using var tx = await db.Database.BeginTransactionAsync(ct);
        db.Products.Add(product);
        await SaveAsync(request, ct);
        await audit.WriteAsync("product.create", "product", product.Id.ToString(), $"Created product {product.Name} ({product.Slug}) with {product.Variants.Count} variant(s)",
            AuditDiff.Between(new Dictionary<string, object?>(), Snapshot(product)), ct);
        await tx.CommitAsync(ct);
        return await GetAsync(product.Id, ct);
    }

    public async Task<AdminProductWrite> ReplaceAsync(Guid id, string? ifMatch, AdminProductRequest request, CancellationToken ct)
    {
        if (string.IsNullOrWhiteSpace(ifMatch))
        {
            throw new ApiException(ProblemCodes.ValidationFailed, "Send the ETag from GET in an If-Match header.", [new ProblemError("If-Match", "is required")]);
        }

        var expected = ifMatch.Trim();
        if (expected.StartsWith("W/", StringComparison.Ordinal))
        {
            expected = expected[2..];
        }

        if (expected.Length < 3 || expected[0] != '"' || expected[^1] != '"' || !long.TryParse(expected.AsSpan(1, expected.Length - 2), NumberStyles.None, CultureInfo.InvariantCulture, out _))
        {
            throw new ApiException(ProblemCodes.ValidationFailed, "If-Match must be the ETag returned by GET.", [new ProblemError("If-Match", "is not a valid ETag")]);
        }

        await ValidateAsync(request, ct);
        await using var tx = await db.Database.BeginTransactionAsync(ct);
        var current = await db.Database.SqlQuery<long>($"SELECT xmin::text::bigint AS \"Value\" FROM products WHERE id = {id} FOR UPDATE").ToListAsync(ct);
        if (current.Count == 0)
        {
            throw new ApiException(ProblemCodes.NotFound, "That product does not exist.");
        }

        if (expected != $"\"{current[0].ToString(CultureInfo.InvariantCulture)}\"")
        {
            throw new ApiException(ProblemCodes.ConcurrentEdit, "Someone else saved this product first. Reload and try again.");
        }

        var product = await db.Products.Include(p => p.Variants).Include(p => p.Images).FirstAsync(p => p.Id == id, ct);
        await CheckDuplicatesAsync(request, id, ct);
        var before = Snapshot(product);
        Apply(product, request);

        var bySku = product.Variants.ToDictionary(v => v.Sku, StringComparer.Ordinal);
        var requested = new Dictionary<string, ProductVariant>(StringComparer.Ordinal);
        var errors = new List<ProblemError>();
        for (var i = 0; i < request.Variants!.Count; i++)
        {
            var r = request.Variants[i];
            var sku = r.Sku!.Trim();
            if (bySku.TryGetValue(sku, out var existing))
            {
                if (r.StockOnHand!.Value < existing.StockReserved)
                {
                    errors.Add(new ProblemError($"variants[{i}].stockOnHand", $"cannot be below the {existing.StockReserved} units reserved by open orders"));
                }

                existing.Name = r.Name!.Trim();
                existing.Options = r.Options!.Value.GetRawText();
                existing.PriceCents = r.PriceCents!.Value;
                existing.CompareAtCents = r.CompareAtCents;
                existing.StockOnHand = r.StockOnHand.Value;
                existing.Position = r.Position ?? i;
                existing.IsActive = r.IsActive ?? true;
                requested[sku] = existing;
            }
            else
            {
                var added = NewVariant(r);
                product.Variants.Add(added);
                requested[sku] = added;
            }
        }

        if (errors.Count > 0)
        {
            throw new ApiException(ProblemCodes.ValidationFailed, "One or more fields are not valid.", errors);
        }

        foreach (var removed in product.Variants.Where(v => !requested.ContainsKey(v.Sku)))
        {
            removed.IsActive = false;
        }

        db.ProductImages.RemoveRange(product.Images);
        product.Images.Clear();
        ReplaceImages(product, request, requested);
        product.UpdatedAt = DateTimeOffset.UtcNow;

        try
        {
            await SaveAsync(request, ct);
            await audit.WriteAsync("product.update", "product", id.ToString(), $"Updated product {product.Name} ({product.Slug})",
                AuditDiff.Between(before, Snapshot(product)), ct);
            await tx.CommitAsync(ct);
        }
        catch (DbUpdateConcurrencyException)
        {
            throw new ApiException(ProblemCodes.ConcurrentEdit, "Stock changed while saving. Reload and try again.");
        }

        db.ChangeTracker.Clear();
        return await GetAsync(id, ct);
    }

    public async Task<AdminVariantDto> SetStockAsync(Guid variantId, StockRequest request, CancellationToken ct)
    {
        new Validator().Require(request.StockOnHand is >= 0, "stockOnHand", "must be zero or more").ThrowIfInvalid();
        var n = request.StockOnHand!.Value;
        await using var tx = await db.Database.BeginTransactionAsync(ct);
        var old = await db.ProductVariants.AsNoTracking().Where(x => x.Id == variantId).Select(x => new { x.Sku, x.StockOnHand }).FirstOrDefaultAsync(ct);
        var rows = await db.Database.ExecuteSqlInterpolatedAsync(
            $"UPDATE product_variants SET stock_on_hand = {n} WHERE id = {variantId} AND stock_reserved <= {n}", ct);
        if (rows == 0)
        {
            var reserved = await db.ProductVariants.AsNoTracking().Where(v => v.Id == variantId).Select(v => (int?)v.StockReserved).FirstOrDefaultAsync(ct)
                ?? throw new ApiException(ProblemCodes.NotFound, "That variant does not exist.");
            throw new ApiException(ProblemCodes.ValidationFailed, "Stock is below what open orders reserved.",
                [new ProblemError("stockOnHand", $"cannot be below the {reserved} units reserved by open orders")]);
        }

        // Bumps the product row so an editor holding an older ETag gets concurrent_edit instead of overwriting this stock.
        await db.Database.ExecuteSqlInterpolatedAsync(
            $"UPDATE products SET updated_at = now() WHERE id = (SELECT product_id FROM product_variants WHERE id = {variantId})", ct);
        await audit.WriteAsync("stock.set", "variant", variantId.ToString(), $"Set stock of {old!.Sku} to {n} (was {old.StockOnHand})",
            new Dictionary<string, object?[]> { ["stockOnHand"] = [old.StockOnHand, n] }, ct);
        await tx.CommitAsync(ct);
        var v = await db.ProductVariants.AsNoTracking().FirstAsync(x => x.Id == variantId, ct);
        return new AdminVariantDto(
            v.Id, v.Sku, v.Name, JsonDocs.Parse(v.Options), v.PriceCents, v.CompareAtCents,
            Math.Max(0, v.StockOnHand - v.StockReserved), v.IsActive, v.StockOnHand, v.StockReserved, v.Position);
    }

    private static ProductVariant NewVariant(AdminVariantRequest r) => new()
    {
        Sku = r.Sku!.Trim(),
        Name = r.Name!.Trim(),
        Options = r.Options!.Value.GetRawText(),
        PriceCents = r.PriceCents!.Value,
        CompareAtCents = r.CompareAtCents,
        StockOnHand = r.StockOnHand!.Value,
        Position = r.Position ?? 0,
        IsActive = r.IsActive ?? true,
    };

    private static Dictionary<string, object?> Snapshot(Product p)
    {
        var s = new Dictionary<string, object?>
        {
            ["slug"] = p.Slug,
            ["name"] = p.Name,
            ["tagline"] = p.Tagline,
            ["description"] = p.Description,
            ["categoryId"] = p.CategoryId.ToString(),
            ["kind"] = p.Kind,
            ["status"] = p.Status,
            ["featuredRank"] = p.FeaturedRank,
            ["images"] = p.Images.Count,
        };
        foreach (var v in p.Variants)
        {
            s[$"variant {v.Sku}.name"] = v.Name;
            s[$"variant {v.Sku}.priceCents"] = v.PriceCents;
            s[$"variant {v.Sku}.compareAtCents"] = v.CompareAtCents;
            s[$"variant {v.Sku}.stockOnHand"] = v.StockOnHand;
            s[$"variant {v.Sku}.isActive"] = v.IsActive;
        }

        return s;
    }

    private static void Apply(Product p, AdminProductRequest r)
    {
        p.Slug = r.Slug!.Trim();
        p.Name = r.Name!.Trim();
        p.Tagline = r.Tagline!.Trim();
        p.Description = r.Description!.Trim();
        p.CategoryId = r.CategoryId!.Value;
        p.Kind = r.Kind!;
        p.Specs = r.Specs!.Value.GetRawText();
        p.Model = r.Model!.Value.GetRawText();
        p.Status = r.Status!;
        p.FeaturedRank = r.FeaturedRank;
    }

    private static void ReplaceImages(Product product, AdminProductRequest r, Dictionary<string, ProductVariant> bySku)
    {
        var position = 0;
        foreach (var i in r.Images ?? [])
        {
            product.Images.Add(new ProductImage
            {
                Url = i.Url!.Trim(),
                Alt = i.Alt?.Trim() ?? string.Empty,
                Position = position++,
                VariantId = i.VariantSku is { Length: > 0 } sku ? bySku[sku.Trim()].Id : null,
            });
        }
    }

    private async Task SaveAsync(AdminProductRequest request, CancellationToken ct)
    {
        try
        {
            await db.SaveChangesAsync(ct);
        }
        catch (DbUpdateException ex) when (ex.InnerException is PostgresException { SqlState: PostgresErrorCodes.UniqueViolation } pg)
        {
            // A concurrent create or rename won the race after our pre-check.
            throw Duplicate(pg.ConstraintName?.Contains("sku", StringComparison.OrdinalIgnoreCase) == true
                ? [new ProblemError("variants[0].sku", "is already used by another variant")]
                : [new ProblemError("slug", "is already used by another product")]);
        }
        catch (DbUpdateException ex) when (ex.InnerException is PostgresException { SqlState: PostgresErrorCodes.CheckViolation } pg)
        {
            throw new ApiException(ProblemCodes.ValidationFailed, "A value breaks a stock or price rule.",
                [new ProblemError("variants", $"violates {pg.ConstraintName}")]);
        }
    }

    private static ApiException Duplicate(IReadOnlyList<ProblemError> errors) =>
        new(ProblemCodes.ValidationFailed, "That slug or SKU is already in use.", errors, StatusCodes.Status409Conflict);

    private async Task CheckDuplicatesAsync(AdminProductRequest r, Guid? productId, CancellationToken ct)
    {
        var errors = new List<ProblemError>();
        var slug = r.Slug!.Trim();
        if (await db.Products.AnyAsync(p => p.Slug == slug && p.Id != productId, ct))
        {
            errors.Add(new ProblemError("slug", "is already used by another product"));
        }

        var skus = r.Variants!.Select(v => v.Sku!.Trim()).ToList();
        var taken = (await db.ProductVariants.AsNoTracking().Where(v => skus.Contains(v.Sku) && v.ProductId != productId)
            .Select(v => v.Sku).ToListAsync(ct)).ToHashSet();
        for (var i = 0; i < skus.Count; i++)
        {
            if (taken.Contains(skus[i]))
            {
                errors.Add(new ProblemError($"variants[{i}].sku", "is already used by another variant"));
            }
        }

        if (errors.Count > 0)
        {
            throw Duplicate(errors);
        }
    }

    private async Task ValidateAsync(AdminProductRequest r, CancellationToken ct)
    {
        var v = new Validator()
            .Require(r.Slug is not null && SlugPattern().IsMatch(r.Slug.Trim()), "slug", "must be 3-120 characters of a-z, 0-9 and -")
            .Text(r.Name, "name", 1, 120)
            .Text(r.Tagline, "tagline", 1, 160)
            .Text(r.Description, "description", 1, 10000)
            .Require(r.Kind is not null && Kinds.Contains(r.Kind), "kind", "must be watch, strap, case or leather")
            .Require(r.Status is not null && Statuses.Contains(r.Status), "status", "must be draft, active or archived")
            .Require(r.FeaturedRank is null or >= 0, "featuredRank", "must be zero or more");

        if (r.CategoryId is null || !await db.Categories.AnyAsync(c => c.Id == r.CategoryId, ct))
        {
            v.Require(false, "categoryId", "must be an existing category");
        }

        CheckJsonObject(v, r.Specs, "specs");
        CheckJsonObject(v, r.Model, "model");
        if (r.Specs is { ValueKind: JsonValueKind.Object } specs && specs.TryGetProperty("caseSizeMm", out _))
        {
            v.Require(r.Kind == "watch", "specs.caseSizeMm", "is only allowed on watches");
        }
        if (r.Model is { ValueKind: JsonValueKind.Object } model && r.Kind is not null)
        {
            var type = model.TryGetProperty("type", out var t) && t.ValueKind == JsonValueKind.String ? t.GetString() : null;
            v.Require(type == r.Kind, "model.type", "must equal kind");
        }

        var variants = r.Variants ?? [];
        v.Require(variants.Count is >= 1 and <= 50, "variants", "needs 1-50 variants");
        var seen = new HashSet<string>(StringComparer.Ordinal);
        for (var i = 0; i < variants.Count; i++)
        {
            var x = variants[i];
            if (x is null)
            {
                v.Require(false, $"variants[{i}]", "must be an object");
                continue;
            }

            var p = $"variants[{i}]";
            var sku = x.Sku?.Trim();
            v.Require(!string.IsNullOrEmpty(sku), $"{p}.sku", "is required")
                .Require(sku is null or { Length: <= 40 }, $"{p}.sku", "must be 40 characters or fewer")
                .Require(sku is null || seen.Add(sku), $"{p}.sku", "appears twice in this request")
                .Text(x.Name, $"{p}.name", 1, 120)
                .Require(x.PriceCents is > 0, $"{p}.priceCents", "must be greater than zero")
                .Require(x.CompareAtCents is null || (x.PriceCents is { } price && x.CompareAtCents > price), $"{p}.compareAtCents", "must be greater than priceCents")
                .Require(x.StockOnHand is >= 0, $"{p}.stockOnHand", "must be zero or more")
                .Require(x.Position is null or >= 0, $"{p}.position", "must be zero or more");
            if (x.Options is not { ValueKind: JsonValueKind.Object } options || options.GetRawText().Length > 2048)
            {
                v.Require(false, $"{p}.options", "must be an object up to 2 KB");
            }
        }

        var images = r.Images ?? [];
        v.Require(images.Count <= 20, "images", "allows at most 20 images");
        for (var i = 0; i < images.Count; i++)
        {
            if (images[i] is null)
            {
                v.Require(false, $"images[{i}]", "must be an object");
                continue;
            }

            var url = images[i].Url?.Trim();
            v.Require(url is { Length: > 0 and <= 400 } && (url.StartsWith("/renders/", StringComparison.Ordinal) || url.StartsWith("/media/", StringComparison.Ordinal) || url.StartsWith("https://", StringComparison.Ordinal)),
                    $"images[{i}].url", "must start with /renders/, /media/ or https:// (up to 400 characters)")
                .Require((images[i].Alt?.Length ?? 0) <= 200, $"images[{i}].alt", "must be at most 200 characters")
                .Require(images[i].VariantSku is null or "" || seen.Contains(images[i].VariantSku!.Trim()), $"images[{i}].variantSku", "must match a variant sku in this request");
        }

        v.ThrowIfInvalid();
    }

    private static void CheckJsonObject(Validator v, JsonElement? value, string field)
    {
        var ok = value is { ValueKind: JsonValueKind.Object } o && System.Text.Encoding.UTF8.GetByteCount(o.GetRawText()) <= JsonLimitBytes;
        v.Require(ok, field, "must be a JSON object up to 8 KB");
    }
}
