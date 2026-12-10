namespace Store.Api.Features.Cart;

public sealed record AddCartItemRequest(Guid? VariantId, int? Quantity);

public sealed record UpdateCartItemRequest(int? Quantity);

public sealed record CartLineDto(
    Guid Id, Guid VariantId, string ProductSlug, string ProductName, string VariantName, ImageDto? Image,
    int UnitPriceCents, int CurrentPriceCents, int Quantity, int Available, int LineTotalCents);

public sealed record CartDto(Guid Id, IReadOnlyList<CartLineDto> Lines, int ItemCount, int SubtotalCents, int FreeShippingThresholdCents);
