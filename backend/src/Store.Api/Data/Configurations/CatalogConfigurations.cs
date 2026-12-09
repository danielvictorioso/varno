using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using Store.Api.Domain;

namespace Store.Api.Data.Configurations;

public class CategoryConfiguration : IEntityTypeConfiguration<Category>
{
    public void Configure(EntityTypeBuilder<Category> b)
    {
        b.ToTable("categories");
        b.HasKey(c => c.Id);
        b.Property(c => c.Id).ValueGeneratedNever();
        b.Property(c => c.Slug).HasMaxLength(60).IsRequired();
        b.Property(c => c.Name).HasMaxLength(80).IsRequired();
        b.Property(c => c.SortOrder).HasDefaultValue(0);
        b.HasIndex(c => c.Slug).IsUnique();
    }
}

public class ProductConfiguration : IEntityTypeConfiguration<Product>
{
    public void Configure(EntityTypeBuilder<Product> b)
    {
        b.ToTable("products", t =>
        {
            t.HasCheckConstraint("ck_products_kind", "kind in ('watch','strap','case','leather')");
            t.HasCheckConstraint("ck_products_status", "status in ('draft','active','archived')");
        });
        b.HasKey(p => p.Id);
        b.Property(p => p.Id).ValueGeneratedNever();
        b.Property(p => p.Slug).HasMaxLength(120).IsRequired();
        b.Property(p => p.Name).HasMaxLength(120).IsRequired();
        b.Property(p => p.Tagline).HasMaxLength(160).IsRequired();
        b.Property(p => p.Description).HasColumnType("text").IsRequired();
        b.Property(p => p.Kind).HasMaxLength(20).IsRequired();
        b.Property(p => p.Specs).HasColumnType("jsonb").HasDefaultValueSql("'{}'").IsRequired();
        b.Property(p => p.Model).HasColumnType("jsonb").HasDefaultValueSql("'{}'").IsRequired();
        b.Property(p => p.Status).HasMaxLength(12).HasDefaultValue(ProductStatus.Draft).IsRequired();
        b.Property(p => p.RatingAvg).HasPrecision(3, 2).HasDefaultValue(0m);
        b.Property(p => p.RatingCount).HasDefaultValue(0);
        b.Property(p => p.Search)
            .HasColumnName("search")
            .HasColumnType("tsvector")
            .HasComputedColumnSql(
                "setweight(to_tsvector('english', coalesce(name, '')), 'A') || " +
                "setweight(to_tsvector('english', coalesce(tagline, '')), 'B') || " +
                "setweight(to_tsvector('english', coalesce(description, '')), 'C')",
                stored: true);
        b.Property(p => p.CreatedAt).HasDefaultValueSql("now()");
        b.Property(p => p.UpdatedAt).HasDefaultValueSql("now()");
        b.HasIndex(p => p.Slug).IsUnique();
        b.HasIndex(p => p.CategoryId);
        b.HasIndex(p => p.Status);
        b.HasIndex(p => p.CreatedAt);
        b.HasIndex(p => p.Search).HasMethod("GIN");
        b.HasOne(p => p.Category).WithMany(c => c.Products).HasForeignKey(p => p.CategoryId).OnDelete(DeleteBehavior.Restrict);
    }
}

public class ProductVariantConfiguration : IEntityTypeConfiguration<ProductVariant>
{
    public void Configure(EntityTypeBuilder<ProductVariant> b)
    {
        b.ToTable("product_variants", t =>
        {
            t.HasCheckConstraint("ck_product_variants_price", "price_cents > 0");
            t.HasCheckConstraint("ck_product_variants_compare_at", "compare_at_cents > price_cents");
            t.HasCheckConstraint("ck_product_variants_stock_on_hand", "stock_on_hand >= 0");
            t.HasCheckConstraint("ck_product_variants_stock_reserved", "stock_reserved >= 0 AND stock_reserved <= stock_on_hand");
        });
        b.HasKey(v => v.Id);
        b.Property(v => v.Id).ValueGeneratedNever();
        b.Property(v => v.Sku).HasMaxLength(40).IsRequired();
        b.Property(v => v.Name).HasMaxLength(120).IsRequired();
        b.Property(v => v.Options).HasColumnType("jsonb").HasDefaultValueSql("'{}'").IsRequired();
        b.Property(v => v.StockOnHand).HasDefaultValue(0);
        b.Property(v => v.StockReserved).HasDefaultValue(0);
        b.Property(v => v.Position).HasDefaultValue(0);
        // CLR default is false, so the default must not be used to skip the value on insert.
        b.Property(v => v.IsActive).HasDefaultValue(true).ValueGeneratedNever();
        b.Property(v => v.Version)
            .HasColumnName("xmin")
            .HasColumnType("xid")
            .ValueGeneratedOnAddOrUpdate()
            .IsConcurrencyToken();
        b.HasIndex(v => v.Sku).IsUnique();
        b.HasIndex(v => v.ProductId);
        b.HasIndex(v => v.PriceCents);
        b.HasOne(v => v.Product).WithMany(p => p.Variants).HasForeignKey(v => v.ProductId).OnDelete(DeleteBehavior.Cascade);
    }
}

public class ProductImageConfiguration : IEntityTypeConfiguration<ProductImage>
{
    public void Configure(EntityTypeBuilder<ProductImage> b)
    {
        b.ToTable("product_images");
        b.HasKey(i => i.Id);
        b.Property(i => i.Id).ValueGeneratedNever();
        b.Property(i => i.Url).HasMaxLength(400).IsRequired();
        b.Property(i => i.Alt).HasMaxLength(200).IsRequired();
        b.Property(i => i.Position).HasDefaultValue(0);
        b.HasIndex(i => new { i.ProductId, i.Position });
        b.HasOne(i => i.Product).WithMany(p => p.Images).HasForeignKey(i => i.ProductId).OnDelete(DeleteBehavior.Cascade);
        b.HasOne(i => i.Variant).WithMany().HasForeignKey(i => i.VariantId).OnDelete(DeleteBehavior.SetNull);
    }
}
