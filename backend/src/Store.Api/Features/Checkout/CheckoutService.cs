using System.Security.Claims;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Store.Api.Data;
using Store.Api.Domain;
using Store.Api.Features.Cart;
using Store.Api.Features.Payments;
using Store.Api.Infrastructure;

namespace Store.Api.Features.Checkout;

public interface ICheckoutService
{
    Task<CheckoutResponse> PlaceAsync(CheckoutRequest request, CancellationToken ct);
}

public sealed class CheckoutService(
    StoreDbContext db, ICartService carts, IPaymentGateway gateway, IOrderPaymentService payments,
    IHttpContextAccessor accessor, ILogger<CheckoutService> logger) : ICheckoutService
{
    public const int StandardShippingCents = 1200;
    public const int ExpressShippingCents = 2800;
    public static readonly TimeSpan ReservationWindow = TimeSpan.FromMinutes(15);

    public static int ShippingFor(string method, int subtotalCents) => method == "express"
        ? ExpressShippingCents
        : subtotalCents >= CartService.FreeShippingThresholdCents ? 0 : StandardShippingCents;

    public async Task<CheckoutResponse> PlaceAsync(CheckoutRequest request, CancellationToken ct)
    {
        Validate(request);
        var userId = Guid.TryParse(accessor.HttpContext?.User.FindFirstValue(ClaimTypes.NameIdentifier), out var id) ? id : (Guid?)null;
        var cartId = (await carts.GetOrCreateAsync(ct)).Id;

        Order order = null!;
        var created = false;
        List<ProblemError>? repriced = null;
        await using (var tx = await db.Database.BeginTransactionAsync(ct))
        {
            await db.Database.ExecuteSqlInterpolatedAsync($"SELECT 1 FROM carts WHERE id = {cartId} FOR UPDATE", ct);
            db.ChangeTracker.Clear();

            var lines = await db.CartItems.Include(i => i.Variant).ThenInclude(v => v.Product)
                .Where(i => i.CartId == cartId).OrderBy(i => i.VariantId).ToListAsync(ct);
            if (lines.Count == 0)
            {
                throw new ApiException(ProblemCodes.CartEmpty, "Your cart is empty.");
            }

            var existing = await db.Orders.Include(o => o.Items)
                .FirstOrDefaultAsync(o => o.CartId == cartId && o.Status == OrderStatus.PendingPayment && o.ReservationExpiresAt > DateTimeOffset.UtcNow, ct);
            if (existing is not null)
            {
                order = existing;
            }
            else
            {
                var gone = lines.FirstOrDefault(l => !l.Variant.IsActive || l.Variant.Product.Status != ProductStatus.Active);
                if (gone is not null)
                {
                    throw new ApiException(ProblemCodes.OutOfStock, "An item in your cart is no longer available.",
                        [new ProblemError(gone.VariantId.ToString(), "is no longer available", 0)]);
                }

                var stale = lines.Where(l => l.UnitPriceCents != l.Variant.PriceCents).ToList();
                if (stale.Count > 0)
                {
                    repriced = [.. stale.Select(l => new ProblemError(l.VariantId.ToString(), $"price changed from {l.UnitPriceCents} to {l.Variant.PriceCents} cents"))];
                    foreach (var line in stale)
                    {
                        line.UnitPriceCents = line.Variant.PriceCents;
                    }

                    await db.SaveChangesAsync(ct);
                    await tx.CommitAsync(ct);
                }
                else
                {
                    foreach (var line in lines)
                    {
                        var rows = await db.Database.ExecuteSqlInterpolatedAsync(
                            $"""
                             UPDATE product_variants SET stock_reserved = stock_reserved + {line.Quantity}
                             WHERE id = {line.VariantId} AND is_active AND stock_on_hand - stock_reserved >= {line.Quantity}
                             """, ct);
                        if (rows == 0)
                        {
                            var available = await db.ProductVariants.AsNoTracking().Where(v => v.Id == line.VariantId)
                                .Select(v => Math.Max(0, v.StockOnHand - v.StockReserved)).FirstOrDefaultAsync(ct);
                            throw new ApiException(ProblemCodes.OutOfStock, "Not enough stock for an item in your cart.",
                                [new ProblemError(line.VariantId.ToString(), $"only {available} available", available)]);
                        }
                    }

                    var number = (await db.Database.SqlQuery<long>($"SELECT nextval('order_number_seq') AS \"Value\"").ToListAsync(ct)).Single();
                    var subtotal = lines.Sum(l => l.UnitPriceCents * l.Quantity);
                    var shipping = ShippingFor(request.ShippingMethod!, subtotal);
                    var now = DateTimeOffset.UtcNow;
                    order = new Order
                    {
                        Number = "VR-" + number,
                        AccessToken = Tokens.New(),
                        UserId = userId,
                        CartId = cartId,
                        Email = request.Email!.Trim(),
                        Status = OrderStatus.PendingPayment,
                        ShippingMethod = request.ShippingMethod!,
                        ShippingAddress = JsonSerializer.Serialize(Trim(request.ShippingAddress!), ProblemFactory.Json),
                        SubtotalCents = subtotal,
                        ShippingCents = shipping,
                        TaxCents = 0,
                        TotalCents = subtotal + shipping,
                        PaymentProvider = gateway.Provider,
                        ReservationExpiresAt = Micro(now + ReservationWindow),
                        CreatedAt = Micro(now),
                        UpdatedAt = Micro(now),
                    };
                    foreach (var line in lines)
                    {
                        order.Items.Add(new OrderItem
                        {
                            ProductId = line.Variant.ProductId,
                            VariantId = line.VariantId,
                            ProductName = line.Variant.Product.Name,
                            VariantName = line.Variant.Name,
                            Sku = line.Variant.Sku,
                            UnitPriceCents = line.UnitPriceCents,
                            Quantity = line.Quantity,
                            LineTotalCents = line.UnitPriceCents * line.Quantity,
                        });
                    }

                    order.Events.Add(new OrderEvent { Status = OrderStatus.PendingPayment, Actor = "system", CreatedAt = Micro(now) });
                    db.Orders.Add(order);
                    await db.SaveChangesAsync(ct);
                    await tx.CommitAsync(ct);
                    created = true;
                }
            }
        }

        if (repriced is not null)
        {
            throw new ApiException(ProblemCodes.PriceChanged, "Prices changed; your cart was updated.", repriced);
        }

        PaymentInit init;
        try
        {
            init = await gateway.CreateAsync(order, ct);
        }
        catch (Exception ex) when (created && ex is not OperationCanceledException)
        {
            logger.LogError(ex, "Payment creation failed for order {OrderId}; releasing the reservation", order.Id);
            await payments.ExpireAsync(order.Id, "payment provider unavailable", CancellationToken.None);
            throw ex as ApiException ?? new ApiException(ProblemCodes.PaymentsUnavailable);
        }

        if (init.PaymentIntentId is not null && order.PaymentIntentId is null)
        {
            await db.Orders.Where(o => o.Id == order.Id && o.PaymentIntentId == null)
                .ExecuteUpdateAsync(s => s.SetProperty(o => o.PaymentIntentId, init.PaymentIntentId), ct);
        }

        return new CheckoutResponse(order.Id, order.Number, order.AccessToken, order.TotalCents, init.Provider,
            init.ClientSecret, init.PublishableKey, order.ReservationExpiresAt);
    }

    private static DateTimeOffset Micro(DateTimeOffset value) => new(value.UtcTicks - value.UtcTicks % 10, TimeSpan.Zero);

    private static ShippingAddressDto Trim(ShippingAddressDto a) => new(
        a.FullName?.Trim(), a.Line1?.Trim(), string.IsNullOrWhiteSpace(a.Line2) ? null : a.Line2.Trim(),
        a.City?.Trim(), a.Region?.Trim(), a.PostalCode?.Trim(), a.Country?.Trim().ToUpperInvariant(),
        string.IsNullOrWhiteSpace(a.Phone) ? null : a.Phone.Trim());

    private static void Validate(CheckoutRequest r)
    {
        var v = new Validator().Email(r.Email)
            .Require(r.ShippingMethod is "standard" or "express", "shippingMethod", "must be standard or express")
            .Require(r.ShippingAddress is not null, "shippingAddress", "is required");
        if (r.ShippingAddress is { } a)
        {
            v.Text(a.FullName, "shippingAddress.fullName", 1, 120)
                .Text(a.Line1, "shippingAddress.line1", 1, 160)
                .Require(string.IsNullOrWhiteSpace(a.Line2) || a.Line2.Length <= 160, "shippingAddress.line2", "must be at most 160 characters")
                .Text(a.City, "shippingAddress.city", 1, 80)
                .Text(a.Region, "shippingAddress.region", 1, 80)
                .Text(a.PostalCode, "shippingAddress.postalCode", 1, 20)
                .Require(a.Country?.Trim().Length == 2 && a.Country.Trim().All(char.IsLetter), "shippingAddress.country", "must be an ISO 3166-1 alpha-2 code")
                .Require(string.IsNullOrWhiteSpace(a.Phone) || a.Phone.Length <= 30, "shippingAddress.phone", "must be at most 30 characters");
        }

        v.ThrowIfInvalid();
    }
}
