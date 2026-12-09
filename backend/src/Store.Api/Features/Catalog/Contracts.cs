using System.Text.Json;

namespace Store.Api.Features.Catalog;

public sealed record ProductCardDto(
    Guid Id, string Slug, string Name, string Tagline, string Kind, CategoryDto Category,
    int FromPriceCents, int? CompareAtCents, ImageDto Image, decimal RatingAvg, int RatingCount, bool InStock);

public sealed record VariantDto(
    Guid Id, string Sku, string Name, JsonElement Options, int PriceCents, int? CompareAtCents, int Available, bool IsActive);

public sealed record ProductDetailDto(
    Guid Id, string Slug, string Name, string Tagline, string Kind, CategoryDto Category,
    int FromPriceCents, int? CompareAtCents, ImageDto Image, decimal RatingAvg, int RatingCount, bool InStock,
    string Description, JsonElement Specs, JsonElement Model, IReadOnlyList<VariantDto> Variants, IReadOnlyList<ImageDto> Images);

public sealed record ProductListDto(IReadOnlyList<ProductCardDto> Items, string? NextCursor, int Total);
