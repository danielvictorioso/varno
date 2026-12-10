using Store.Api.Features.Catalog;

namespace Store.Api.Features.Collections;

public sealed record CollectionCardDto(string Slug, string Title, string Dek, ImageDto? HeroImage, int ProductCount);

public sealed record CollectionDto(
    string Slug, string Title, string Dek, ImageDto? HeroImage, int ProductCount, IReadOnlyList<string> Story, IReadOnlyList<ProductCardDto> Products);

public sealed record AdminCollectionRequest(
    string? Slug, string? Title, string? Dek, string? Story, Guid? HeroProductId, string? Status, int? SortOrder, IReadOnlyList<Guid>? ProductIds);

public sealed record AdminCollectionDto(
    Guid Id, string Slug, string Title, string Dek, string Story, Guid? HeroProductId, string Status, int SortOrder,
    IReadOnlyList<Guid> ProductIds, DateTimeOffset CreatedAt, DateTimeOffset UpdatedAt);

public sealed record FeaturedRequest(IReadOnlyList<Guid>? ProductIds);

public sealed record FeaturedDto(IReadOnlyList<Guid> ProductIds);

/// <summary>ProductCard plus the admin-only fields; drafts are included.</summary>
public sealed record FeaturedCardDto(
    Guid Id, string Slug, string Name, string Tagline, string Kind, CategoryDto Category,
    int FromPriceCents, int? CompareAtCents, ImageDto? Image, decimal RatingAvg, int RatingCount, bool InStock,
    string Status, int FeaturedRank);
