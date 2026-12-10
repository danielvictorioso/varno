using System.Globalization;
using System.Text.Json;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using Store.Api.Domain;
using Store.Api.Features;
using Store.Api.Features.Checkout;
using Store.Api.Infrastructure;

namespace Store.Api.Data.Seed;

/// <summary>
/// Demo history for dev and E2E: the seeded customer's addresses, orders, return and wishlist, plus about 40 paid orders from six
/// demo shoppers so the analytics charts have shape. Every part checks first and only fills what is empty, so reruns change nothing
/// and no user other than the seeded customer and the demo shoppers is ever touched. Stock is never changed.
/// </summary>
public static class DemoHistorySeeder
{
    public const string DemoDomain = "varno.test";
    public const int DemoShoppers = 6;
    public const int BulkOrders = 40;

    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);

    public static async Task RunAsync(IServiceProvider services, IConfiguration config, ILogger logger, CancellationToken ct = default)
    {
        var db = services.GetRequiredService<StoreDbContext>();
        var users = services.GetRequiredService<UserManager<AppUser>>();
        var products = await db.Products.AsNoTracking().Where(p => p.Status == ProductStatus.Active)
            .Include(p => p.Variants.Where(v => v.IsActive).OrderBy(v => v.Position)).OrderBy(p => p.Slug).ToListAsync(ct);
        products = [.. products.Where(p => p.Variants.Count > 0)];
        if (products.Count < 4)
        {
            logger.LogWarning("Demo history skipped: the catalog is not seeded");
            return;
        }

        var customerEmail = config["Seed:CustomerEmail"];
        var customer = string.IsNullOrWhiteSpace(customerEmail) ? null : await users.FindByEmailAsync(customerEmail);
        if (customer is not null)
        {
            await SeedCustomerAsync(db, customer, products, ct);
        }

        await SeedShoppersAsync(db, users, products, config["Seed:AdminEmail"], ct);
    }

    private static async Task SeedCustomerAsync(StoreDbContext db, AppUser customer, List<Product> products, CancellationToken ct)
    {
        if (!await db.Addresses.AnyAsync(a => a.UserId == customer.Id, ct))
        {
            db.Addresses.Add(Address(customer, "Home", "12 Alder Lane", "Portland", "OR", "97205", true));
            db.Addresses.Add(Address(customer, "Work", "400 Harbor Street, Suite 5", "Seattle", "WA", "98101", false));
            await db.SaveChangesAsync(ct);
        }

        if (!await db.WishlistItems.AnyAsync(w => w.UserId == customer.Id, ct))
        {
            foreach (var p in products.Where(p => p.FeaturedRank != null).OrderBy(p => p.FeaturedRank).Take(2))
            {
                db.WishlistItems.Add(new WishlistItem { UserId = customer.Id, ProductId = p.Id });
            }

            await db.SaveChangesAsync(ct);
        }

        if (await db.Orders.AnyAsync(o => o.UserId == customer.Id, ct))
        {
            return;
        }

        var now = DateTimeOffset.UtcNow;
        var delivered = await AddOrderAsync(db, customer, customer.Email!, [(products[0], 1), (products[8 % products.Count], 1)], now.AddDays(-30), OrderStatus.Delivered, "ups", ct);
        await AddOrderAsync(db, customer, customer.Email!, [(products[1], 1)], now.AddDays(-8), OrderStatus.Shipped, "dhl", ct);
        await AddOrderAsync(db, customer, customer.Email!, [(products[2], 1)], now.AddDays(-1), OrderStatus.Paid, null, ct);

        var returned = delivered.Items.First();
        var seq = (await db.Database.SqlQuery<long>($"SELECT nextval('return_number_seq') AS \"Value\"").ToListAsync(ct)).Single();
        var request = new ReturnRequest
        {
            Number = "RT-" + seq.ToString(CultureInfo.InvariantCulture),
            OrderId = delivered.Id,
            UserId = customer.Id,
            Status = ReturnStatus.Approved,
            Reason = "wrong_size",
            Note = "The case sits too large on my wrist.",
            ResolutionNote = "Approved. Send it back in its original packaging.",
            CreatedAt = now.AddDays(-5),
            UpdatedAt = now.AddDays(-4),
        };
        request.Items.Add(new ReturnItem { OrderItemId = returned.Id, Quantity = 1 });
        db.ReturnRequests.Add(request);
        await db.SaveChangesAsync(ct);
    }

    private static async Task SeedShoppersAsync(StoreDbContext db, UserManager<AppUser> users, List<Product> products, string? adminEmail, CancellationToken ct)
    {
        var rng = new Random(2026);
        var now = DateTimeOffset.UtcNow;
        var plan = Enumerable.Range(0, BulkOrders).Select(i => (Shopper: i % DemoShoppers + 1, DaysAgo: 2 + (int)(Math.Pow(rng.NextDouble(), 1.4) * 355), Seed: i)).ToList();
        var admin = string.IsNullOrWhiteSpace(adminEmail) ? null : await users.FindByEmailAsync(adminEmail);
        var refunded = 0;

        foreach (var shopper in Enumerable.Range(1, DemoShoppers))
        {
            var email = $"demo{shopper}@{DemoDomain}";
            if (await users.FindByEmailAsync(email) is not null)
            {
                continue;
            }

            var mine = plan.Where(p => p.Shopper == shopper).OrderByDescending(p => p.DaysAgo).ToList();
            var user = new AppUser
            {
                UserName = email, Email = email, EmailConfirmed = true, DisplayName = $"Demo Shopper {shopper}",
                CreatedAt = now.AddDays(-(mine[0].DaysAgo + 1)),
            };
            // A random password nobody is told: these accounts exist only to own orders.
            var created = await users.CreateAsync(user, Tokens.New() + "aA1!");
            if (!created.Succeeded)
            {
                throw new InvalidOperationException("Demo shopper seed failed: " + string.Join("; ", created.Errors.Select(e => e.Description)));
            }

            await users.AddToRoleAsync(user, Roles.Customer);

            foreach (var order in mine)
            {
                var pick = new Random(order.Seed * 31 + 5);
                var lines = Enumerable.Range(0, 1 + pick.Next(3)).Select(_ => (products[pick.Next(products.Count)], 1 + pick.Next(2))).DistinctBy(l => l.Item1.Id).ToList();
                var status = order.DaysAgo < 4 ? OrderStatus.Paid : order.DaysAgo < 9 ? OrderStatus.Shipped : OrderStatus.Delivered;
                var placed = await AddOrderAsync(db, user, email, lines, now.AddDays(-order.DaysAgo).AddMinutes(pick.Next(600)), status,
                    status == OrderStatus.Paid ? null : Features.Care.Carriers.All[pick.Next(4)], ct);

                // A couple of old orders were partly refunded so refund totals are not flat zero.
                if (admin is not null && refunded < 3 && status == OrderStatus.Delivered && order.DaysAgo > 60 && order.Seed % 7 == 3)
                {
                    var cents = placed.TotalCents / 5;
                    placed.RefundedCents = cents;
                    db.Refunds.Add(new Refund
                    {
                        OrderId = placed.Id, AmountCents = cents, Reason = "Goodwill after a delayed delivery", Provider = "fake",
                        Status = "succeeded", CreatedBy = admin.Id, CreatedAt = placed.CreatedAt.AddDays(14),
                    });
                    await db.SaveChangesAsync(ct);
                    refunded++;
                }
            }
        }
    }

    private static Address Address(AppUser user, string label, string line1, string city, string region, string postal, bool isDefault) => new()
    {
        UserId = user.Id, Label = label, FullName = string.IsNullOrWhiteSpace(user.DisplayName) ? "Customer" : user.DisplayName,
        Line1 = line1, City = city, Region = region, PostalCode = postal, Country = "US", Phone = "+1 555 0100", IsDefaultShipping = isDefault,
    };

    /// <summary>Inserts a paid order (and, per its final status, the fulfilment trail and shipment) without touching stock.</summary>
    private static async Task<Order> AddOrderAsync(
        StoreDbContext db, AppUser user, string email, List<(Product Product, int Quantity)> lines, DateTimeOffset created, string finalStatus, string? carrier, CancellationToken ct)
    {
        var number = (await db.Database.SqlQuery<long>($"SELECT nextval('order_number_seq') AS \"Value\"").ToListAsync(ct)).Single();
        var cart = new Cart { Token = Tokens.New(), UserId = user.Id, Status = CartStatus.Converted, CreatedAt = created, UpdatedAt = created };
        var subtotal = lines.Sum(l => l.Product.Variants[0].PriceCents * l.Quantity);
        var shipping = CheckoutService.ShippingFor("standard", subtotal);
        var paidAt = created.AddMinutes(4);
        var order = new Order
        {
            Number = "VR-" + number.ToString(CultureInfo.InvariantCulture),
            AccessToken = Tokens.New(),
            UserId = user.Id,
            Cart = cart,
            Email = email,
            Status = finalStatus,
            ShippingMethod = "standard",
            ShippingAddress = JsonSerializer.Serialize(new { fullName = user.DisplayName, line1 = "12 Alder Lane", city = "Portland", region = "OR", postalCode = "97205", country = "US" }, Json),
            SubtotalCents = subtotal,
            ShippingCents = shipping,
            TotalCents = subtotal + shipping,
            PaymentProvider = "fake",
            ReservationExpiresAt = created.AddHours(1),
            CreatedAt = created,
            UpdatedAt = created,
            PaidAt = paidAt,
        };
        foreach (var (product, quantity) in lines)
        {
            var variant = product.Variants[0];
            order.Items.Add(new OrderItem
            {
                ProductId = product.Id, VariantId = variant.Id, ProductName = product.Name, VariantName = variant.Name, Sku = variant.Sku,
                UnitPriceCents = variant.PriceCents, Quantity = quantity, LineTotalCents = variant.PriceCents * quantity,
            });
        }

        order.Events.Add(new OrderEvent { Status = OrderStatus.PendingPayment, Actor = "system", CreatedAt = created });
        order.Events.Add(new OrderEvent { Status = OrderStatus.Paid, Actor = "system", CreatedAt = paidAt });
        if (finalStatus is OrderStatus.Shipped or OrderStatus.Delivered)
        {
            var packed = paidAt.AddHours(20);
            var shipped = packed.AddHours(6);
            order.Events.Add(new OrderEvent { Status = OrderStatus.Fulfilled, Actor = "admin", CreatedAt = packed });
            order.Events.Add(new OrderEvent { Status = OrderStatus.Shipped, Actor = "admin", Note = $"{carrier!.ToUpperInvariant()} tracking added", CreatedAt = shipped });
            var shipment = new Shipment
            {
                Order = order, Carrier = carrier!, TrackingNumber = TrackingNumber(carrier!, number),
                EstimatedDelivery = DateOnly.FromDateTime(shipped.AddDays(5).UtcDateTime), CreatedAt = shipped,
            };
            shipment.Events.Add(new ShipmentEvent { Status = "label_created", Location = "Portland, OR", OccurredAt = shipped });
            shipment.Events.Add(new ShipmentEvent { Status = "in_transit", Location = "Sacramento, CA", Note = "Departed carrier facility", OccurredAt = shipped.AddDays(1) });
            if (finalStatus == OrderStatus.Delivered)
            {
                var delivered = shipped.AddDays(4);
                order.Events.Add(new OrderEvent { Status = OrderStatus.Delivered, Actor = "admin", CreatedAt = delivered });
                shipment.Events.Add(new ShipmentEvent { Status = "out_for_delivery", Location = "Local depot", OccurredAt = delivered.AddHours(-5) });
                shipment.Events.Add(new ShipmentEvent { Status = "delivered", Location = "Front door", Note = "Left at the front door", OccurredAt = delivered });
            }

            db.Shipments.Add(shipment);
        }

        db.Orders.Add(order);
        await db.SaveChangesAsync(ct);
        return order;
    }

    private static string TrackingNumber(string carrier, long seed) => carrier switch
    {
        "ups" => "1Z999AA1" + (10000000 + seed).ToString(CultureInfo.InvariantCulture),
        "fedex" => "7712" + (100000000 + seed).ToString(CultureInfo.InvariantCulture),
        "usps" => "9400111899" + (1000000000 + seed).ToString(CultureInfo.InvariantCulture),
        _ => "JD0146" + (10000000 + seed).ToString(CultureInfo.InvariantCulture),
    };
}
