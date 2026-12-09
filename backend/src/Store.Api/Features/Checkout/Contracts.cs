using Store.Api.Infrastructure;

namespace Store.Api.Features.Checkout;

public sealed record ShippingAddressDto(
    string? FullName, string? Line1, string? Line2, string? City, string? Region, string? PostalCode, string? Country, string? Phone);

public sealed record CheckoutRequest(string? Email, ShippingAddressDto? ShippingAddress, string? ShippingMethod) : IIdempotentRequest;

public sealed record CheckoutResponse(
    Guid OrderId, string Number, string AccessToken, int TotalCents, string Provider,
    string? ClientSecret, string? PublishableKey, DateTimeOffset ReservationExpiresAt);
