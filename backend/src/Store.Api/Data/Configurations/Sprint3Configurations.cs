using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using Store.Api.Domain;

namespace Store.Api.Data.Configurations;

public class AddressConfiguration : IEntityTypeConfiguration<Address>
{
    public void Configure(EntityTypeBuilder<Address> b)
    {
        b.ToTable("addresses");
        b.HasKey(a => a.Id);
        b.Property(a => a.Id).ValueGeneratedNever();
        b.Property(a => a.Label).HasMaxLength(40);
        b.Property(a => a.FullName).HasMaxLength(120).IsRequired();
        b.Property(a => a.Line1).HasMaxLength(120).IsRequired();
        b.Property(a => a.Line2).HasMaxLength(120);
        b.Property(a => a.City).HasMaxLength(80).IsRequired();
        b.Property(a => a.Region).HasMaxLength(80).IsRequired();
        b.Property(a => a.PostalCode).HasMaxLength(20).IsRequired();
        b.Property(a => a.Country).HasColumnType("char(2)").IsRequired();
        b.Property(a => a.Phone).HasMaxLength(30);
        b.Property(a => a.IsDefaultShipping).HasDefaultValue(false).ValueGeneratedNever();
        b.Property(a => a.CreatedAt).HasDefaultValueSql("now()");
        b.Property(a => a.UpdatedAt).HasDefaultValueSql("now()");
        b.HasIndex(a => a.UserId);
        b.HasIndex(a => a.UserId).IsUnique().HasFilter("is_default_shipping").HasDatabaseName("ux_addresses_default_shipping");
        b.HasOne(a => a.User).WithMany().HasForeignKey(a => a.UserId).OnDelete(DeleteBehavior.Cascade);
    }
}

public class CollectionConfiguration : IEntityTypeConfiguration<Collection>
{
    public void Configure(EntityTypeBuilder<Collection> b)
    {
        b.ToTable("collections", t => t.HasCheckConstraint("ck_collections_status", "status in ('draft','published')"));
        b.HasKey(c => c.Id);
        b.Property(c => c.Id).ValueGeneratedNever();
        b.Property(c => c.Slug).HasMaxLength(80).IsRequired();
        b.Property(c => c.Title).HasMaxLength(80).IsRequired();
        b.Property(c => c.Dek).HasMaxLength(200).IsRequired();
        b.Property(c => c.Story).HasColumnType("text").HasDefaultValue(string.Empty).IsRequired();
        b.Property(c => c.Status).HasMaxLength(12).HasDefaultValue(CollectionStatus.Draft).IsRequired();
        b.Property(c => c.CreatedAt).HasDefaultValueSql("now()");
        b.Property(c => c.UpdatedAt).HasDefaultValueSql("now()");
        b.HasIndex(c => c.Slug).IsUnique();
        b.HasOne(c => c.HeroProduct).WithMany().HasForeignKey(c => c.HeroProductId).OnDelete(DeleteBehavior.SetNull);
    }
}

public class CollectionProductConfiguration : IEntityTypeConfiguration<CollectionProduct>
{
    public void Configure(EntityTypeBuilder<CollectionProduct> b)
    {
        b.ToTable("collection_products");
        b.HasKey(c => new { c.CollectionId, c.ProductId });
        b.HasOne(c => c.Collection).WithMany(c => c.Products).HasForeignKey(c => c.CollectionId).OnDelete(DeleteBehavior.Cascade);
        b.HasOne(c => c.Product).WithMany().HasForeignKey(c => c.ProductId).OnDelete(DeleteBehavior.Cascade);
    }
}

public class WishlistItemConfiguration : IEntityTypeConfiguration<WishlistItem>
{
    public void Configure(EntityTypeBuilder<WishlistItem> b)
    {
        b.ToTable("wishlist_items");
        b.HasKey(w => new { w.UserId, w.ProductId });
        b.Property(w => w.CreatedAt).HasDefaultValueSql("now()");
        b.HasOne(w => w.User).WithMany().HasForeignKey(w => w.UserId).OnDelete(DeleteBehavior.Cascade);
        b.HasOne(w => w.Product).WithMany().HasForeignKey(w => w.ProductId).OnDelete(DeleteBehavior.Cascade);
    }
}

public class ShipmentConfiguration : IEntityTypeConfiguration<Shipment>
{
    public void Configure(EntityTypeBuilder<Shipment> b)
    {
        b.ToTable("shipments", t => t.HasCheckConstraint("ck_shipments_carrier", "carrier in ('ups','fedex','usps','dhl')"));
        b.HasKey(s => s.Id);
        b.Property(s => s.Id).ValueGeneratedNever();
        b.Property(s => s.Carrier).HasMaxLength(40).IsRequired();
        b.Property(s => s.TrackingNumber).HasMaxLength(60).IsRequired();
        b.Property(s => s.EstimatedDelivery).HasColumnType("date");
        b.Property(s => s.CreatedAt).HasDefaultValueSql("now()");
        b.HasIndex(s => s.OrderId).IsUnique();
        b.HasOne(s => s.Order).WithMany().HasForeignKey(s => s.OrderId).OnDelete(DeleteBehavior.Cascade);
    }
}

public class ShipmentEventConfiguration : IEntityTypeConfiguration<ShipmentEvent>
{
    public void Configure(EntityTypeBuilder<ShipmentEvent> b)
    {
        b.ToTable("shipment_events", t => t.HasCheckConstraint("ck_shipment_events_status",
            "status in ('label_created','in_transit','out_for_delivery','delivered','exception')"));
        b.HasKey(e => e.Id);
        b.Property(e => e.Id).ValueGeneratedNever();
        b.Property(e => e.Status).HasMaxLength(20).IsRequired();
        b.Property(e => e.Location).HasMaxLength(80);
        b.Property(e => e.Note).HasMaxLength(280);
        b.Property(e => e.OccurredAt).HasDefaultValueSql("now()");
        b.HasIndex(e => new { e.ShipmentId, e.OccurredAt });
        b.HasOne(e => e.Shipment).WithMany(s => s.Events).HasForeignKey(e => e.ShipmentId).OnDelete(DeleteBehavior.Cascade);
    }
}

public class ReturnRequestConfiguration : IEntityTypeConfiguration<ReturnRequest>
{
    public void Configure(EntityTypeBuilder<ReturnRequest> b)
    {
        b.ToTable("return_requests", t =>
        {
            t.HasCheckConstraint("ck_return_requests_status", "status in ('requested','approved','rejected','received','refunded','cancelled')");
            t.HasCheckConstraint("ck_return_requests_reason", "reason in ('changed_mind','wrong_size','not_as_described','damaged','other')");
        });
        b.HasKey(r => r.Id);
        b.Property(r => r.Id).ValueGeneratedNever();
        b.Property(r => r.Number).HasMaxLength(16).IsRequired();
        b.Property(r => r.Status).HasMaxLength(12).HasDefaultValue(ReturnStatus.Requested).IsRequired();
        b.Property(r => r.Reason).HasMaxLength(20).IsRequired();
        b.Property(r => r.Note).HasMaxLength(1000);
        b.Property(r => r.ResolutionNote).HasMaxLength(280);
        b.Property(r => r.CreatedAt).HasDefaultValueSql("now()");
        b.Property(r => r.UpdatedAt).HasDefaultValueSql("now()");
        b.HasIndex(r => r.Number).IsUnique();
        b.HasIndex(r => r.OrderId);
        b.HasIndex(r => new { r.UserId, r.CreatedAt }).IsDescending(false, true);
        b.HasIndex(r => new { r.Status, r.CreatedAt });
        b.HasOne(r => r.Order).WithMany().HasForeignKey(r => r.OrderId).OnDelete(DeleteBehavior.Restrict);
        b.HasOne(r => r.User).WithMany().HasForeignKey(r => r.UserId).OnDelete(DeleteBehavior.Restrict);
    }
}

public class ReturnItemConfiguration : IEntityTypeConfiguration<ReturnItem>
{
    public void Configure(EntityTypeBuilder<ReturnItem> b)
    {
        b.ToTable("return_items", t => t.HasCheckConstraint("ck_return_items_quantity", "quantity >= 1"));
        b.HasKey(i => new { i.ReturnId, i.OrderItemId });
        b.HasOne(i => i.Return).WithMany(r => r.Items).HasForeignKey(i => i.ReturnId).OnDelete(DeleteBehavior.Cascade);
        b.HasOne(i => i.OrderItem).WithMany().HasForeignKey(i => i.OrderItemId).OnDelete(DeleteBehavior.Cascade);
    }
}

public class RefundConfiguration : IEntityTypeConfiguration<Refund>
{
    public void Configure(EntityTypeBuilder<Refund> b)
    {
        b.ToTable("refunds", t =>
        {
            t.HasCheckConstraint("ck_refunds_amount", "amount_cents > 0");
            t.HasCheckConstraint("ck_refunds_status", "status in ('succeeded','pending','failed')");
            t.HasCheckConstraint("ck_refunds_provider", "provider in ('stripe','fake')");
        });
        b.HasKey(r => r.Id);
        b.Property(r => r.Id).ValueGeneratedNever();
        b.Property(r => r.Reason).HasMaxLength(280).IsRequired();
        b.Property(r => r.Provider).HasMaxLength(10).IsRequired();
        b.Property(r => r.ProviderRef).HasMaxLength(80);
        b.Property(r => r.Status).HasMaxLength(10).IsRequired();
        b.Property(r => r.CreatedAt).HasDefaultValueSql("now()");
        b.HasIndex(r => r.OrderId);
        b.HasOne(r => r.Order).WithMany().HasForeignKey(r => r.OrderId).OnDelete(DeleteBehavior.Restrict);
        b.HasOne(r => r.Return).WithMany().HasForeignKey(r => r.ReturnId).OnDelete(DeleteBehavior.SetNull);
        b.HasOne(r => r.Creator).WithMany().HasForeignKey(r => r.CreatedBy).OnDelete(DeleteBehavior.Restrict);
    }
}

public class EmailOutboxConfiguration : IEntityTypeConfiguration<EmailOutboxMessage>
{
    public void Configure(EntityTypeBuilder<EmailOutboxMessage> b)
    {
        b.ToTable("email_outbox", t => t.HasCheckConstraint("ck_email_outbox_status", "status in ('pending','sent','failed')"));
        b.HasKey(e => e.Id);
        b.Property(e => e.Id).ValueGeneratedNever();
        b.Property(e => e.ToEmail).HasMaxLength(254).IsRequired();
        b.Property(e => e.Template).HasMaxLength(40).IsRequired();
        b.Property(e => e.Payload).HasColumnType("jsonb").IsRequired();
        b.Property(e => e.Status).HasMaxLength(10).HasDefaultValue(EmailStatus.Pending).IsRequired();
        b.Property(e => e.LastError).HasMaxLength(400);
        b.Property(e => e.CreatedAt).HasDefaultValueSql("now()");
        b.HasIndex(e => new { e.Status, e.CreatedAt });
    }
}

public class MediaAssetConfiguration : IEntityTypeConfiguration<MediaAsset>
{
    public void Configure(EntityTypeBuilder<MediaAsset> b)
    {
        b.ToTable("media_assets");
        b.HasKey(m => m.Id);
        b.Property(m => m.Id).ValueGeneratedNever();
        b.Property(m => m.CreatedAt).HasDefaultValueSql("now()");
        b.HasOne(m => m.Uploader).WithMany().HasForeignKey(m => m.UploadedBy).OnDelete(DeleteBehavior.Restrict);
    }
}

public class AuditEntryConfiguration : IEntityTypeConfiguration<AuditEntry>
{
    public void Configure(EntityTypeBuilder<AuditEntry> b)
    {
        b.ToTable("audit_log");
        b.HasKey(a => a.Id);
        b.Property(a => a.Id).ValueGeneratedNever();
        b.Property(a => a.ActorLabel).HasMaxLength(254).IsRequired();
        b.Property(a => a.Action).HasMaxLength(60).IsRequired();
        b.Property(a => a.EntityType).HasMaxLength(40).IsRequired();
        b.Property(a => a.EntityId).HasMaxLength(64).IsRequired();
        b.Property(a => a.Summary).HasMaxLength(280).IsRequired();
        b.Property(a => a.Changes).HasColumnType("jsonb");
        b.Property(a => a.Ip).HasMaxLength(45);
        b.Property(a => a.CreatedAt).HasDefaultValueSql("now()");
        b.HasIndex(a => new { a.EntityType, a.EntityId });
        b.HasIndex(a => a.CreatedAt).IsDescending();
        b.HasOne<AppUser>().WithMany().HasForeignKey(a => a.ActorUserId).OnDelete(DeleteBehavior.SetNull);
    }
}
