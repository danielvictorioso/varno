using System.Globalization;
using Microsoft.EntityFrameworkCore;
using Store.Api.Data;
using Store.Api.Domain;
using Store.Api.Features.Account;
using Store.Api.Features.Orders;
using Store.Api.Features.Returns;
using Store.Api.Infrastructure;

namespace Store.Api.Features.Admin;

public interface IAdminCustomerService
{
    Task<Page<AdminCustomerDto>> ListAsync(string? q, string? cursor, int? limit, CancellationToken ct);

    Task<AdminCustomerDetailDto> GetAsync(Guid id, CancellationToken ct);
}

public sealed class AdminCustomerService(StoreDbContext db) : IAdminCustomerService
{
    /// <summary>Statuses an order passes through once it has been paid.</summary>
    internal static readonly string[] PaidFamily =
        [OrderStatus.Paid, OrderStatus.Fulfilled, OrderStatus.Shipped, OrderStatus.Delivered, OrderStatus.Refunded];

    public async Task<Page<AdminCustomerDto>> ListAsync(string? q, string? cursor, int? limit, CancellationToken ct)
    {
        var take = Cursor.Limit(limit);
        var query = Customers(db);
        if (!string.IsNullOrWhiteSpace(q))
        {
            var like = "%" + q.Trim().Replace("\\", "\\\\").Replace("%", "\\%").Replace("_", "\\_") + "%";
            query = query.Where(u => EF.Functions.ILike(u.Email!, like, "\\") || EF.Functions.ILike(u.DisplayName, like, "\\"));
        }

        if (!string.IsNullOrEmpty(cursor))
        {
            var parts = Cursor.Decode(cursor, 2);
            if (!long.TryParse(parts[0], NumberStyles.Integer, CultureInfo.InvariantCulture, out var ticks) || !Guid.TryParse(parts[1], out var id))
            {
                throw new ApiException(ProblemCodes.ValidationFailed, "The cursor is not valid.", [new ProblemError("cursor", "is not valid")]);
            }

            var created = new DateTimeOffset(ticks, TimeSpan.Zero);
            query = query.Where(u => u.CreatedAt < created || (u.CreatedAt == created && u.Id.CompareTo(id) < 0));
        }

        var rows = await Project(query.OrderByDescending(u => u.CreatedAt).ThenByDescending(u => u.Id).Take(take + 1)).ToListAsync(ct);
        string? next = null;
        if (rows.Count > take)
        {
            var last = rows[take - 1];
            next = Cursor.Encode(last.CreatedAt.UtcTicks.ToString(CultureInfo.InvariantCulture), last.Id.ToString());
        }

        return new Page<AdminCustomerDto>([.. rows.Take(take)], next);
    }

    public async Task<AdminCustomerDetailDto> GetAsync(Guid id, CancellationToken ct)
    {
        var customer = await Project(Customers(db).Where(u => u.Id == id)).FirstOrDefaultAsync(ct)
            ?? throw new ApiException(ProblemCodes.NotFound, "That customer does not exist.");
        var addresses = await db.Addresses.AsNoTracking().Where(a => a.UserId == id).OrderByDescending(a => a.IsDefaultShipping).ThenBy(a => a.CreatedAt)
            .Select(a => new AddressDto(a.Id, a.Label, a.FullName, a.Line1, a.Line2, a.City, a.Region, a.PostalCode, a.Country, a.Phone, a.IsDefaultShipping))
            .ToListAsync(ct);
        var orders = await db.Orders.AsNoTracking().Where(o => o.UserId == id).OrderByDescending(o => o.CreatedAt).Take(100)
            .Select(o => new OrderSummaryDto(o.Id, o.Number, o.Status, o.TotalCents, o.Items.Sum(i => i.Quantity), o.CreatedAt)).ToListAsync(ct);
        var rows = await ReturnMapper.Include(db.ReturnRequests.AsNoTracking().Where(r => r.UserId == id)).OrderByDescending(r => r.CreatedAt).Take(100).ToListAsync(ct);
        return new AdminCustomerDetailDto(customer, addresses, orders, await ReturnMapper.ToDtosAsync(db, rows, ct));
    }

    /// <summary>Everyone who is not staff or an admin.</summary>
    internal static IQueryable<AppUser> Customers(StoreDbContext db) =>
        db.Users.AsNoTracking().Where(u => !(from ur in db.UserRoles
                                              join r in db.Roles on ur.RoleId equals r.Id
                                              where ur.UserId == u.Id && (r.Name == Roles.Staff || r.Name == Roles.Admin)
                                              select 1).Any());

    private IQueryable<AdminCustomerDto> Project(IQueryable<AppUser> users) =>
        users.Select(u => new AdminCustomerDto(
            u.Id, u.Email ?? string.Empty, u.DisplayName, u.CreatedAt,
            db.Orders.Count(o => o.UserId == u.Id && PaidFamily.Contains(o.Status)),
            db.Orders.Where(o => o.UserId == u.Id && PaidFamily.Contains(o.Status)).Sum(o => (long?)(o.TotalCents - o.RefundedCents)) ?? 0,
            db.Orders.Where(o => o.UserId == u.Id && PaidFamily.Contains(o.Status)).Max(o => (DateTimeOffset?)o.PaidAt),
            u.DeletedAt != null));
}
