namespace Store.Api.Domain;

public class Address
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public Guid UserId { get; set; }
    public AppUser User { get; set; } = null!;
    public string? Label { get; set; }
    public string FullName { get; set; } = string.Empty;
    public string Line1 { get; set; } = string.Empty;
    public string? Line2 { get; set; }
    public string City { get; set; } = string.Empty;
    public string Region { get; set; } = string.Empty;
    public string PostalCode { get; set; } = string.Empty;
    public string Country { get; set; } = string.Empty;
    public string? Phone { get; set; }
    public bool IsDefaultShipping { get; set; }
    public DateTimeOffset CreatedAt { get; set; } = DateTimeOffset.UtcNow;
    public DateTimeOffset UpdatedAt { get; set; } = DateTimeOffset.UtcNow;
}

public class Collection
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public string Slug { get; set; } = string.Empty;
    public string Title { get; set; } = string.Empty;
    public string Dek { get; set; } = string.Empty;
    public string Story { get; set; } = string.Empty;
    public Guid? HeroProductId { get; set; }
    public Product? HeroProduct { get; set; }
    public string Status { get; set; } = CollectionStatus.Draft;
    public int SortOrder { get; set; }
    public DateTimeOffset CreatedAt { get; set; } = DateTimeOffset.UtcNow;
    public DateTimeOffset UpdatedAt { get; set; } = DateTimeOffset.UtcNow;
    public List<CollectionProduct> Products { get; set; } = [];
}

public static class CollectionStatus
{
    public const string Draft = "draft";
    public const string Published = "published";
}

public class CollectionProduct
{
    public Guid CollectionId { get; set; }
    public Collection Collection { get; set; } = null!;
    public Guid ProductId { get; set; }
    public Product Product { get; set; } = null!;
    public int Position { get; set; }
}

public class WishlistItem
{
    public Guid UserId { get; set; }
    public AppUser User { get; set; } = null!;
    public Guid ProductId { get; set; }
    public Product Product { get; set; } = null!;
    public DateTimeOffset CreatedAt { get; set; } = DateTimeOffset.UtcNow;
}

public class Shipment
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public Guid OrderId { get; set; }
    public Order Order { get; set; } = null!;
    public string Carrier { get; set; } = string.Empty;
    public string TrackingNumber { get; set; } = string.Empty;
    public DateOnly? EstimatedDelivery { get; set; }
    public DateTimeOffset CreatedAt { get; set; } = DateTimeOffset.UtcNow;
    public List<ShipmentEvent> Events { get; set; } = [];
}

public class ShipmentEvent
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public Guid ShipmentId { get; set; }
    public Shipment Shipment { get; set; } = null!;
    public string Status { get; set; } = string.Empty;
    public string? Location { get; set; }
    public string? Note { get; set; }
    public DateTimeOffset OccurredAt { get; set; } = DateTimeOffset.UtcNow;
}

public class ReturnRequest
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public string Number { get; set; } = string.Empty;
    public Guid OrderId { get; set; }
    public Order Order { get; set; } = null!;
    public Guid UserId { get; set; }
    public AppUser User { get; set; } = null!;
    public string Status { get; set; } = ReturnStatus.Requested;
    public string Reason { get; set; } = string.Empty;
    public string? Note { get; set; }
    public string? ResolutionNote { get; set; }
    public DateTimeOffset CreatedAt { get; set; } = DateTimeOffset.UtcNow;
    public DateTimeOffset UpdatedAt { get; set; } = DateTimeOffset.UtcNow;
    public List<ReturnItem> Items { get; set; } = [];
}

public static class ReturnStatus
{
    public const string Requested = "requested";
    public const string Approved = "approved";
    public const string Rejected = "rejected";
    public const string Received = "received";
    public const string Refunded = "refunded";
    public const string Cancelled = "cancelled";
}

public class ReturnItem
{
    public Guid ReturnId { get; set; }
    public ReturnRequest Return { get; set; } = null!;
    public Guid OrderItemId { get; set; }
    public OrderItem OrderItem { get; set; } = null!;
    public int Quantity { get; set; }
}

public class Refund
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public Guid OrderId { get; set; }
    public Order Order { get; set; } = null!;
    public Guid? ReturnId { get; set; }
    public ReturnRequest? Return { get; set; }
    public int AmountCents { get; set; }
    public string Reason { get; set; } = string.Empty;
    public string Provider { get; set; } = string.Empty;
    public string? ProviderRef { get; set; }
    public string Status { get; set; } = string.Empty;
    public Guid CreatedBy { get; set; }
    public AppUser Creator { get; set; } = null!;
    public DateTimeOffset CreatedAt { get; set; } = DateTimeOffset.UtcNow;
}

public class EmailOutboxMessage
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public string ToEmail { get; set; } = string.Empty;
    public string Template { get; set; } = string.Empty;
    /// <summary>jsonb document.</summary>
    public string Payload { get; set; } = "{}";
    public string Status { get; set; } = EmailStatus.Pending;
    public int Attempts { get; set; }
    public string? LastError { get; set; }
    public DateTimeOffset CreatedAt { get; set; } = DateTimeOffset.UtcNow;
    public DateTimeOffset? SentAt { get; set; }
}

public static class EmailStatus
{
    public const string Pending = "pending";
    public const string Sent = "sent";
    public const string Failed = "failed";
}

public class MediaAsset
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public int Width { get; set; }
    public int Height { get; set; }
    public int Bytes { get; set; }
    public Guid UploadedBy { get; set; }
    public AppUser Uploader { get; set; } = null!;
    public DateTimeOffset CreatedAt { get; set; } = DateTimeOffset.UtcNow;
}

public class AuditEntry
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public Guid? ActorUserId { get; set; }
    public string ActorLabel { get; set; } = string.Empty;
    public string Action { get; set; } = string.Empty;
    public string EntityType { get; set; } = string.Empty;
    public string EntityId { get; set; } = string.Empty;
    public string Summary { get; set; } = string.Empty;
    /// <summary>jsonb document: { field: [before, after] }.</summary>
    public string? Changes { get; set; }
    public string? Ip { get; set; }
    public DateTimeOffset CreatedAt { get; set; } = DateTimeOffset.UtcNow;
}
