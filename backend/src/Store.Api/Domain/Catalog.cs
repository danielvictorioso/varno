using NpgsqlTypes;

namespace Store.Api.Domain;

public class Category
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public string Slug { get; set; } = string.Empty;
    public string Name { get; set; } = string.Empty;
    public int SortOrder { get; set; }
    public List<Product> Products { get; set; } = [];
}

public class Product
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public string Slug { get; set; } = string.Empty;
    public string Name { get; set; } = string.Empty;
    public string Tagline { get; set; } = string.Empty;
    public string Description { get; set; } = string.Empty;
    public Guid CategoryId { get; set; }
    public Category Category { get; set; } = null!;
    public string Kind { get; set; } = string.Empty;
    /// <summary>jsonb document.</summary>
    public string Specs { get; set; } = "{}";
    /// <summary>jsonb document, procedural model base params.</summary>
    public string Model { get; set; } = "{}";
    public string Status { get; set; } = ProductStatus.Draft;
    public int? FeaturedRank { get; set; }
    public decimal RatingAvg { get; set; }
    public int RatingCount { get; set; }
    /// <summary>Generated stored tsvector, never written by code.</summary>
    public NpgsqlTsVector Search { get; private set; } = null!;
    public DateTimeOffset CreatedAt { get; set; } = DateTimeOffset.UtcNow;
    public DateTimeOffset UpdatedAt { get; set; } = DateTimeOffset.UtcNow;
    public List<ProductVariant> Variants { get; set; } = [];
    public List<ProductImage> Images { get; set; } = [];
}

public static class ProductStatus
{
    public const string Draft = "draft";
    public const string Active = "active";
    public const string Archived = "archived";
}

public class ProductVariant
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public Guid ProductId { get; set; }
    public Product Product { get; set; } = null!;
    public string Sku { get; set; } = string.Empty;
    public string Name { get; set; } = string.Empty;
    /// <summary>jsonb document.</summary>
    public string Options { get; set; } = "{}";
    public int PriceCents { get; set; }
    public int? CompareAtCents { get; set; }
    public int StockOnHand { get; set; }
    public int StockReserved { get; set; }
    public int Position { get; set; }
    public bool IsActive { get; set; } = true;
    /// <summary>Postgres xmin system column, optimistic concurrency token.</summary>
    public uint Version { get; set; }
}

public class ProductImage
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public Guid ProductId { get; set; }
    public Product Product { get; set; } = null!;
    public Guid? VariantId { get; set; }
    public ProductVariant? Variant { get; set; }
    public string Url { get; set; } = string.Empty;
    public string Alt { get; set; } = string.Empty;
    public int Position { get; set; }
}
