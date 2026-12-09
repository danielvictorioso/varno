using System.Text.Json;
using Store.Api.Features.Care;

namespace Store.Api.Features.Orders;

public sealed record OrderItemDto(
    Guid Id, string ProductSlug, string ProductName, string VariantName, string Sku, ImageDto? Image,
    int UnitPriceCents, int Quantity, int LineTotalCents, int ReturnableQuantity);

public sealed record OrderEventDto(string Status, string? Note, DateTimeOffset CreatedAt);

public sealed record OrderSummaryDto(Guid Id, string Number, string Status, int TotalCents, int ItemCount, DateTimeOffset CreatedAt);

public sealed record OrderDto(
    Guid Id, string Number, string Status, int TotalCents, int ItemCount, DateTimeOffset CreatedAt,
    string Email, IReadOnlyList<OrderItemDto> Items, JsonElement ShippingAddress, string ShippingMethod,
    int SubtotalCents, int ShippingCents, int TaxCents, IReadOnlyList<OrderEventDto> Events,
    DateTimeOffset? ReservationExpiresAt, DateTimeOffset? PaidAt,
    int RefundedCents, ShipmentDto? Shipment, IReadOnlyList<OrderReturnRefDto> Returns, DateTimeOffset? ReturnableUntil);
