using System.Text.Json;
using Store.Api.Features.Catalog;

namespace Store.Api.Features.Admin;

public sealed record LowStockDto(Guid VariantId, string Sku, string ProductName, string VariantName, int Available);

public sealed record RevenueDayDto(string Date, long Cents);

public sealed record AdminSummaryDto(
    long Revenue30dCents, int Orders30d, IReadOnlyDictionary<string, int> OrdersByStatus,
    IReadOnlyList<LowStockDto> LowStock, IReadOnlyList<RevenueDayDto> RevenueByDay);

public sealed record AdminProductCardDto(
    Guid Id, string Slug, string Name, string Tagline, string Kind, CategoryDto Category,
    int FromPriceCents, int? CompareAtCents, ImageDto? Image, decimal RatingAvg, int RatingCount, bool InStock,
    string Status, int VariantCount, int StockTotal, int? FeaturedRank);

public sealed record AdminVariantDto(
    Guid Id, string Sku, string Name, JsonElement Options, int PriceCents, int? CompareAtCents, int Available, bool IsActive,
    int StockOnHand, int StockReserved, int Position);

public sealed record AdminImageDto(string Url, string Alt, Guid? VariantId, string? VariantSku);

public sealed record AdminProductDetailDto(
    Guid Id, string Slug, string Name, string Tagline, string Kind, CategoryDto Category,
    int FromPriceCents, int? CompareAtCents, ImageDto? Image, decimal RatingAvg, int RatingCount, bool InStock,
    string Description, JsonElement Specs, JsonElement Model, IReadOnlyList<AdminVariantDto> Variants, IReadOnlyList<AdminImageDto> Images,
    string Status, int? FeaturedRank);

public sealed record AdminProductWrite(AdminProductDetailDto Product, string ETag);

public sealed record AdminImageRequest(string? Url, string? Alt, string? VariantSku);

public sealed record AdminVariantRequest(
    string? Sku, string? Name, JsonElement? Options, int? PriceCents, int? CompareAtCents, int? StockOnHand, int? Position, bool? IsActive);

public sealed record AdminProductRequest(
    string? Slug, string? Name, string? Tagline, string? Description, Guid? CategoryId, string? Kind, JsonElement? Specs, JsonElement? Model,
    string? Status, int? FeaturedRank, List<AdminImageRequest>? Images, List<AdminVariantRequest>? Variants);

public sealed record StockRequest(int? StockOnHand);

public sealed record OrderStatusRequest(string? Status, string? Note);

public sealed record AdminOrderSummaryDto(Guid Id, string Number, string Status, int TotalCents, int ItemCount, DateTimeOffset CreatedAt, string Email);

public sealed record AdminReviewDto(
    Guid Id, int Rating, string Title, string Body, string AuthorName, DateTimeOffset CreatedAt, string Status, string ProductSlug, string ProductName);

public sealed record ReviewStatusRequest(string? Status);
