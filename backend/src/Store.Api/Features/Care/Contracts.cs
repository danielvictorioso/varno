using Store.Api.Infrastructure;

namespace Store.Api.Features.Care;

public sealed record ShipmentEventDto(string Status, string? Location, string? Note, DateTimeOffset OccurredAt);

public sealed record ShipmentDto(string Carrier, string TrackingNumber, string TrackingUrl, DateOnly? EstimatedDelivery, IReadOnlyList<ShipmentEventDto> Events);

public sealed record OrderReturnRefDto(string Number, string Status);

public sealed record ReturnItemDto(Guid OrderItemId, string ProductName, string VariantName, ImageDto? Image, int Quantity, int UnitPriceCents);

public sealed record ReturnDto(
    Guid Id, string Number, string OrderNumber, string Status, string Reason, string? Note, string? ResolutionNote,
    IReadOnlyList<ReturnItemDto> Items, int RefundCents, DateTimeOffset CreatedAt, DateTimeOffset UpdatedAt);

public sealed record AdminReturnDto(
    Guid Id, string Number, string OrderNumber, string Status, string Reason, string? Note, string? ResolutionNote,
    IReadOnlyList<ReturnItemDto> Items, int RefundCents, DateTimeOffset CreatedAt, DateTimeOffset UpdatedAt, string Email, Guid OrderId);

public sealed record RefundDto(Guid Id, int AmountCents, string Reason, string Provider, string Status, DateTimeOffset CreatedAt, string? ReturnNumber);

public sealed record ReturnItemRequest(Guid? OrderItemId, int? Quantity);

public sealed record CreateReturnRequest(string? Reason, string? Note, List<ReturnItemRequest>? Items) : IIdempotentRequest;

public sealed record ShipmentRequest(string? Carrier, string? TrackingNumber, DateOnly? EstimatedDelivery);

public sealed record ShipmentEventRequest(string? Status, string? Location, string? Note, DateTimeOffset? OccurredAt);

public sealed record ReturnStatusRequest(string? Status, string? ResolutionNote);

public sealed record RefundRequest(int? AmountCents, string? Reason, Guid? ReturnId) : IIdempotentRequest;

public static class Carriers
{
    public static readonly string[] All = ["ups", "fedex", "usps", "dhl"];

    public static string TrackingUrl(string carrier, string number)
    {
        var n = Uri.EscapeDataString(number);
        return carrier switch
        {
            "ups" => $"https://www.ups.com/track?tracknum={n}",
            "fedex" => $"https://www.fedex.com/fedextrack/?trknbr={n}",
            "usps" => $"https://tools.usps.com/go/TrackConfirmAction?tLabels={n}",
            "dhl" => $"https://www.dhl.com/global-en/home/tracking/tracking-express.html?submit=1&tracking-id={n}",
            _ => string.Empty,
        };
    }

    public static ShipmentDto ToDto(Domain.Shipment s) =>
        new(s.Carrier, s.TrackingNumber, TrackingUrl(s.Carrier, s.TrackingNumber), s.EstimatedDelivery,
            [.. s.Events.OrderBy(e => e.OccurredAt).Select(e => new ShipmentEventDto(e.Status, e.Location, e.Note, e.OccurredAt))]);
}
