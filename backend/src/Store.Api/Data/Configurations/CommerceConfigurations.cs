using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using Store.Api.Domain;

namespace Store.Api.Data.Configurations;

public class CartConfiguration : IEntityTypeConfiguration<Cart>
{
    public void Configure(EntityTypeBuilder<Cart> b)
    {
        b.ToTable("carts", t => t.HasCheckConstraint("ck_carts_status", "status in ('active','converted','merged')"));
        b.HasKey(c => c.Id);
        b.Property(c => c.Id).ValueGeneratedNever();
        b.Property(c => c.Token).HasMaxLength(64).IsRequired();
        b.Property(c => c.Status).HasMaxLength(12).HasDefaultValue(CartStatus.Active).IsRequired();
        b.Property(c => c.CreatedAt).HasDefaultValueSql("now()");
        b.Property(c => c.UpdatedAt).HasDefaultValueSql("now()");
        b.HasIndex(c => c.Token).IsUnique();
        b.HasIndex(c => c.UserId).IsUnique().HasFilter("status = 'active'");
        b.HasOne(c => c.User).WithMany().HasForeignKey(c => c.UserId).OnDelete(DeleteBehavior.Restrict);
    }
}

public class CartItemConfiguration : IEntityTypeConfiguration<CartItem>
{
    public void Configure(EntityTypeBuilder<CartItem> b)
    {
        b.ToTable("cart_items", t => t.HasCheckConstraint("ck_cart_items_quantity", "quantity between 1 and 10"));
        b.HasKey(i => i.Id);
        b.Property(i => i.Id).ValueGeneratedNever();
        b.Property(i => i.AddedAt).HasDefaultValueSql("now()");
        b.HasIndex(i => new { i.CartId, i.VariantId }).IsUnique();
        b.HasOne(i => i.Cart).WithMany(c => c.Items).HasForeignKey(i => i.CartId).OnDelete(DeleteBehavior.Cascade);
        b.HasOne(i => i.Variant).WithMany().HasForeignKey(i => i.VariantId).OnDelete(DeleteBehavior.Restrict);
    }
}

public class OrderConfiguration : IEntityTypeConfiguration<Order>
{
    public void Configure(EntityTypeBuilder<Order> b)
    {
        b.ToTable("orders", t =>
        {
            t.HasCheckConstraint("ck_orders_status",
                "status in ('pending_payment','paid','fulfilled','shipped','delivered','cancelled','expired','refunded')");
            t.HasCheckConstraint("ck_orders_refunded", "refunded_cents >= 0 and refunded_cents <= total_cents");
            t.HasCheckConstraint("ck_orders_shipping_method", "shipping_method in ('standard','express')");
        });
        b.HasKey(o => o.Id);
        b.Property(o => o.Id).ValueGeneratedNever();
        b.Property(o => o.Number).HasMaxLength(16).IsRequired();
        b.Property(o => o.AccessToken).HasMaxLength(64).IsRequired();
        b.Property(o => o.Email).HasMaxLength(254).IsRequired();
        b.Property(o => o.Status).HasMaxLength(20).HasDefaultValue(OrderStatus.PendingPayment).IsRequired();
        b.Property(o => o.ShippingMethod).HasMaxLength(10).IsRequired();
        b.Property(o => o.ShippingAddress).HasColumnType("jsonb").IsRequired();
        b.Property(o => o.RefundedCents).HasDefaultValue(0);
        b.Property(o => o.Currency).HasColumnType("char(3)").HasDefaultValue("USD").IsRequired();
        b.Property(o => o.PaymentProvider).HasMaxLength(10).IsRequired();
        b.Property(o => o.PaymentIntentId).HasMaxLength(80);
        b.Property(o => o.CreatedAt).HasDefaultValueSql("now()");
        b.Property(o => o.UpdatedAt).HasDefaultValueSql("now()");
        b.HasIndex(o => o.Number).IsUnique();
        b.HasIndex(o => o.PaymentIntentId).IsUnique();
        b.HasIndex(o => new { o.UserId, o.CreatedAt }).IsDescending(false, true);
        b.HasIndex(o => new { o.Status, o.CreatedAt });
        b.HasIndex(o => o.ReservationExpiresAt).HasFilter("status = 'pending_payment'");
        b.HasOne(o => o.User).WithMany().HasForeignKey(o => o.UserId).OnDelete(DeleteBehavior.Restrict);
        b.HasOne(o => o.Cart).WithMany().HasForeignKey(o => o.CartId).OnDelete(DeleteBehavior.Restrict);
    }
}

public class OrderItemConfiguration : IEntityTypeConfiguration<OrderItem>
{
    public void Configure(EntityTypeBuilder<OrderItem> b)
    {
        b.ToTable("order_items");
        b.HasKey(i => i.Id);
        b.Property(i => i.Id).ValueGeneratedNever();
        b.Property(i => i.ProductName).HasMaxLength(120).IsRequired();
        b.Property(i => i.VariantName).HasMaxLength(120).IsRequired();
        b.Property(i => i.Sku).HasMaxLength(40).IsRequired();
        b.HasIndex(i => i.OrderId);
        b.HasIndex(i => i.VariantId);
        b.HasOne(i => i.Order).WithMany(o => o.Items).HasForeignKey(i => i.OrderId).OnDelete(DeleteBehavior.Cascade);
        b.HasOne(i => i.Product).WithMany().HasForeignKey(i => i.ProductId).OnDelete(DeleteBehavior.Restrict);
        b.HasOne(i => i.Variant).WithMany().HasForeignKey(i => i.VariantId).OnDelete(DeleteBehavior.Restrict);
    }
}

public class OrderEventConfiguration : IEntityTypeConfiguration<OrderEvent>
{
    public void Configure(EntityTypeBuilder<OrderEvent> b)
    {
        b.ToTable("order_events");
        b.HasKey(e => e.Id);
        b.Property(e => e.Id).ValueGeneratedNever();
        b.Property(e => e.Status).HasMaxLength(20).IsRequired();
        b.Property(e => e.Note).HasMaxLength(280);
        b.Property(e => e.Actor).HasMaxLength(10).IsRequired();
        b.Property(e => e.CreatedAt).HasDefaultValueSql("now()");
        b.HasIndex(e => new { e.OrderId, e.CreatedAt });
        b.HasOne(e => e.Order).WithMany(o => o.Events).HasForeignKey(e => e.OrderId).OnDelete(DeleteBehavior.Cascade);
    }
}

public class ReviewConfiguration : IEntityTypeConfiguration<Review>
{
    public void Configure(EntityTypeBuilder<Review> b)
    {
        b.ToTable("reviews", t =>
        {
            t.HasCheckConstraint("ck_reviews_rating", "rating between 1 and 5");
            t.HasCheckConstraint("ck_reviews_status", "status in ('published','hidden')");
        });
        b.HasKey(r => r.Id);
        b.Property(r => r.Id).ValueGeneratedNever();
        b.Property(r => r.Title).HasMaxLength(80).IsRequired();
        b.Property(r => r.Body).HasMaxLength(2000).IsRequired();
        b.Property(r => r.Status).HasMaxLength(10).HasDefaultValue("published").IsRequired();
        b.Property(r => r.CreatedAt).HasDefaultValueSql("now()");
        b.HasIndex(r => new { r.ProductId, r.Status, r.CreatedAt }).IsDescending(false, false, true);
        b.HasIndex(r => new { r.ProductId, r.UserId }).IsUnique();
        b.HasOne(r => r.Product).WithMany().HasForeignKey(r => r.ProductId).OnDelete(DeleteBehavior.Cascade);
        b.HasOne(r => r.User).WithMany().HasForeignKey(r => r.UserId).OnDelete(DeleteBehavior.Restrict);
    }
}

public class IdempotencyKeyConfiguration : IEntityTypeConfiguration<IdempotencyKey>
{
    public void Configure(EntityTypeBuilder<IdempotencyKey> b)
    {
        b.ToTable("idempotency_keys");
        b.HasKey(k => new { k.Scope, k.Key });
        b.Property(k => k.Scope).HasMaxLength(80);
        b.Property(k => k.Key).HasMaxLength(80);
        b.Property(k => k.RequestHash).HasColumnType("char(64)").IsRequired();
        b.Property(k => k.ResponseBody).HasColumnType("jsonb");
        b.Property(k => k.CreatedAt).HasDefaultValueSql("now()");
    }
}

public class StripeEventConfiguration : IEntityTypeConfiguration<StripeEvent>
{
    public void Configure(EntityTypeBuilder<StripeEvent> b)
    {
        b.ToTable("stripe_events");
        b.HasKey(e => e.Id);
        b.Property(e => e.Id).HasMaxLength(80).ValueGeneratedNever();
        b.Property(e => e.Type).HasMaxLength(80).IsRequired();
        b.Property(e => e.ProcessedAt).HasDefaultValueSql("now()");
    }
}
