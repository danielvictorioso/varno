using System.Text.Json;
using Store.Api.Features.Account;
using Store.Api.Features.Care;
using Store.Api.Features.Orders;

namespace Store.Api.Features.Admin;

public sealed record AdminCustomerDto(
    Guid Id, string Email, string DisplayName, DateTimeOffset CreatedAt, int OrdersCount, long TotalSpentCents, DateTimeOffset? LastOrderAt, bool Deleted);

public sealed record AdminCustomerDetailDto(
    AdminCustomerDto Customer, IReadOnlyList<AddressDto> Addresses, IReadOnlyList<OrderSummaryDto> Orders, IReadOnlyList<ReturnDto> Returns);

public sealed record AnalyticsTotals(long RevenueCents, int Orders, long AovCents, long RefundedCents, double ReturnRate, int NewCustomers);

public sealed record RevenuePoint(string Date, long Cents, int Orders);

public sealed record TopProductDto(Guid ProductId, string Name, int Units, long Cents);

public sealed record CategoryMixDto(string Slug, string Name, long Cents);

public sealed record AnalyticsDto(
    string Range, AnalyticsTotals Totals, AnalyticsTotals Previous, IReadOnlyList<RevenuePoint> RevenueSeries, IReadOnlyList<RevenuePoint> PreviousSeries,
    IReadOnlyList<TopProductDto> TopProducts, IReadOnlyList<CategoryMixDto> ByCategory, IReadOnlyDictionary<string, int> StatusMix);

public sealed record AuditEntryDto(
    Guid Id, string Actor, string Action, string EntityType, string EntityId, string Summary, JsonElement? Changes, DateTimeOffset CreatedAt);
