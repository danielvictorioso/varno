using System.Text.Json;
using System.Text.Json.Nodes;
using Store.Api.Features.Care;
using Store.Api.Features.Orders;
using Store.Api.Infrastructure;

namespace Store.Api.Features.Admin;

public static class CareEndpoints
{
    public static IEndpointRouteBuilder MapCare(this RouteGroupBuilder admin)
    {
        admin.MapGet("/orders/{id:guid}", async (Guid id, IOrderQueryService orders, IRefundService refunds, CancellationToken ct) =>
        {
            var order = await orders.GetByIdAsync(id, ct);
            var json = JsonSerializer.SerializeToNode(order, ProblemFactory.Json)!.AsObject();
            json["refunds"] = JsonSerializer.SerializeToNode(await refunds.ListAsync(id, ct), ProblemFactory.Json);
            return Results.Json(json);
        });
        admin.MapPost("/orders/{id:guid}/shipment", async (Guid id, ShipmentRequest request, IShipmentService shipments, CancellationToken ct) =>
            Results.Ok(await shipments.CreateAsync(id, request, ct)));
        admin.MapPost("/orders/{id:guid}/shipment/events", async (Guid id, ShipmentEventRequest request, IShipmentService shipments, CancellationToken ct) =>
            Results.Ok(await shipments.AddEventAsync(id, request, ct)));
        admin.MapPost("/orders/{id:guid}/refunds", async (Guid id, RefundRequest request, IRefundService refunds, CancellationToken ct) =>
                Results.Json(await refunds.CreateAsync(id, request, ct), statusCode: StatusCodes.Status201Created))
            .RequireAuthorization(Policies.AdminOnly)
            .AddEndpointFilter<IdempotencyFilter>();

        admin.MapGet("/returns", async (string? status, string? cursor, int? limit, IAdminReturnService returns, CancellationToken ct) =>
            Results.Ok(await returns.ListAsync(status, cursor, limit, ct)));
        admin.MapGet("/returns/{id:guid}", async (Guid id, IAdminReturnService returns, CancellationToken ct) => Results.Ok(await returns.GetAsync(id, ct)));
        admin.MapPost("/returns/{id:guid}/status", async (Guid id, ReturnStatusRequest request, IAdminReturnService returns, CancellationToken ct) =>
            Results.Ok(await returns.SetStatusAsync(id, request, ct)));

        admin.MapGet("/customers", async (string? q, string? cursor, int? limit, IAdminCustomerService customers, CancellationToken ct) =>
            Results.Ok(await customers.ListAsync(q, cursor, limit, ct)));
        admin.MapGet("/customers/{id:guid}", async (Guid id, IAdminCustomerService customers, CancellationToken ct) =>
            Results.Ok(await customers.GetAsync(id, ct)));

        admin.MapGet("/analytics", async (string? range, IAdminAnalyticsService analytics, CancellationToken ct) =>
            Results.Ok(await analytics.GetAsync(range, ct)));

        admin.MapGet("/audit", async (string? q, string? entityType, string? actor, string? cursor, int? limit, IAdminAuditService audit, CancellationToken ct) =>
            Results.Ok(await audit.ListAsync(q, entityType, actor, cursor, limit, ct))).RequireAuthorization(Policies.AdminOnly);
        return admin;
    }
}
