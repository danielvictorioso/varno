using System.Text.Json;

namespace Store.Api.Features.Catalog;

public sealed record ProductCardDto(
    Guid Id, string Slug, string Name, string Tagline, string Kind, CategoryDto Category,
    int FromPriceCents, int? CompareAtCents, ImageDto? Image, decimal RatingAvg, int RatingCount, bool InStock);

public sealed record VariantDto(
    Guid Id, string Sku, string Name, JsonElement Options, int PriceCents, int? CompareAtCents, int Available, bool IsActive);

public sealed record ProductDetailDto(
    Guid Id, string Slug, string Name, string Tagline, string Kind, CategoryDto Category,
    int FromPriceCents, int? CompareAtCents, ImageDto? Image, decimal RatingAvg, int RatingCount, bool InStock,
    string Description, JsonElement Specs, JsonElement Model, IReadOnlyList<VariantDto> Variants, IReadOnlyList<ImageDto> Images);

public sealed record RelatedProductsDto(IReadOnlyList<ProductCardDto> SameCategory, IReadOnlyList<ProductCardDto> Fits);

public sealed record FacetValue<T>(T Value, int Count);

public sealed record PriceRange(int Min, int Max);

public sealed record Facets(IReadOnlyList<FacetValue<string>> Materials, IReadOnlyList<FacetValue<int>> CaseSizes, PriceRange PriceRange);

public sealed record ProductListDto(IReadOnlyList<ProductCardDto> Items, string? NextCursor, int Total, Facets Facets);

/// <summary>Validated list inputs; <c>Sort</c> null means "featured, or relevance when q is set".</summary>
public sealed record ProductListQuery(
    string? Category, string? Q, int? PriceMin, int? PriceMax, IReadOnlyList<string> Materials, IReadOnlyList<int> CaseSizes,
    bool InStock, string? Sort, string? Cursor, int? Limit);
