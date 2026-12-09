import { useState } from "react";
import { useParams } from "react-router";
import { allowedTransitions, useAdminOrder, useOrderStatus } from "@/api/admin";
import type { AdminOrderFull } from "@/api/adminCare";
import { isApiError } from "@/api/errors";
import type { Order, OrderStatus } from "@/api/types";
import { RefundDialog, RefundsCard, ShipmentCard, canRefund } from "@/components/admin/OrderCare";
import { AdminOnly } from "@/components/admin/role";
import { GuardedLink } from "@/components/admin/guard";
import { ConfirmDialog, ErrorState, StatusTag, scrollRegion } from "@/components/admin/parts";
import { Button } from "@/components/primitives/Button";
import { Skeleton } from "@/components/primitives/Skeleton";
import { useToast } from "@/components/primitives/Toast";
import { STATUS_LABEL, countryName, formatDateTime, formatMoney, optionLabel } from "@/lib/format";
import { useDocumentTitle } from "@/lib/useDocumentTitle";

const MOVE_LABEL: Partial<Record<OrderStatus, string>> = {
  fulfilled: "Mark as packed",
  shipped: "Mark as shipped",
  delivered: "Mark as delivered",
  cancelled: "Cancel order",
};

function Address({ a }: { a: Order["shippingAddress"] }) {
  return (
    <address className="adm-address">
      <span>{a.fullName}</span>
      <span>{a.line1}</span>
      {a.line2 ? <span>{a.line2}</span> : null}
      <span>
        {a.city}, {a.region} {a.postalCode}
      </span>
      <span>{countryName(a.country)}</span>
      {a.phone ? <span className="tabular">{a.phone}</span> : null}
    </address>
  );
}

function Detail({ order }: { order: AdminOrderFull }) {
  const move = useOrderStatus(order.id);
  const toast = useToast();
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [refunding, setRefunding] = useState(false);
  const moves = allowedTransitions(order.status);
  /* Shipping goes through the shipment form; a shipment is marked delivered with a tracking event. */
  const forward = moves.filter((s) => s !== "cancelled" && s !== "shipped" && !(s === "delivered" && order.shipment));
  const canCancel = moves.includes("cancelled");
  const refundable = canRefund(order);

  const run = (status: OrderStatus, note?: string) => {
    move.mutate(
      { status, note },
      {
        onSuccess: () => {
          setConfirmCancel(false);
          toast.show(status === "cancelled" ? "Order cancelled and stock restored." : `Order marked ${STATUS_LABEL[status]?.toLowerCase() ?? status}.`, "success");
        },
        onError: (e) => {
          setConfirmCancel(false);
          toast.show(isApiError(e) && e.code === "invalid_status_transition" ? "That move is no longer allowed. The order was reloaded." : isApiError(e) ? (e.detail ?? e.title) : "Could not update the order.", "error");
        },
      },
    );
  };

  return (
    <>
      <div className="adm-orderhead">
        <div className="adm-orderhead__meta">
          <StatusTag status={order.status} />
          <span className="adm-muted">
            Placed {formatDateTime(order.createdAt)} by <span className="adm-cell-wrap">{order.email}</span>
          </span>
        </div>
        {forward.length > 0 || canCancel || refundable ? (
          <div className="adm-orderhead__actions" role="group" aria-label="Order actions">
            {forward.map((s, i) => (
              <Button key={s} variant={i === 0 ? "primary" : "secondary"} loading={move.isPending && move.variables?.status === s} disabled={move.isPending} onClick={() => run(s)}>
                {MOVE_LABEL[s] ?? STATUS_LABEL[s]}
              </Button>
            ))}
            <AdminOnly>
              {refundable ? (
                <Button variant="secondary" onClick={() => setRefunding(true)}>
                  Refund
                </Button>
              ) : null}
            </AdminOnly>
            {canCancel ? (
              <Button variant="destructive" disabled={move.isPending} onClick={() => setConfirmCancel(true)}>
                {MOVE_LABEL.cancelled}
              </Button>
            ) : null}
          </div>
        ) : (
          <p className="adm-muted">{moves.length > 0 ? "Ship this order from the Shipment card." : "No further moves from this status."}</p>
        )}
      </div>

      <div className="adm-split">
        <section className="adm-card" aria-labelledby="oi-h">
          <h2 className="adm-h2" id="oi-h">
            Items
          </h2>
          <div className="adm-table-wrap adm-table-wrap--flush" {...scrollRegion("Order items")}>
            <table className="adm-table">
              <thead>
                <tr>
                  <th scope="col">Product</th>
                  <th scope="col" className="adm-num">
                    Qty
                  </th>
                  <th scope="col" className="adm-num">
                    Unit
                  </th>
                  <th scope="col" className="adm-num">
                    Total
                  </th>
                </tr>
              </thead>
              <tbody>
                {order.items.map((it) => (
                  <tr key={`${it.sku}`}>
                    <th scope="row" className="adm-cell-strong">
                      <span className="adm-cell-wrap">{it.productName}</span>
                      <span className="adm-sku">
                        {it.variantName} · {it.sku}
                      </span>
                    </th>
                    <td className="adm-num tabular">{it.quantity}</td>
                    <td className="adm-num tabular">{formatMoney(it.unitPriceCents)}</td>
                    <td className="adm-num tabular">{formatMoney(it.lineTotalCents)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <dl className="adm-totals">
            <div>
              <dt>Subtotal</dt>
              <dd className="tabular">{formatMoney(order.subtotalCents)}</dd>
            </div>
            <div>
              <dt>Shipping ({optionLabel(order.shippingMethod)})</dt>
              <dd className="tabular">{formatMoney(order.shippingCents)}</dd>
            </div>
            <div>
              <dt>Tax</dt>
              <dd className="tabular">{formatMoney(order.taxCents)}</dd>
            </div>
            <div className="adm-totals__sum">
              <dt>Total</dt>
              <dd className="tabular">{formatMoney(order.totalCents)}</dd>
            </div>
          </dl>
        </section>

        <div className="adm-stack">
          <ShipmentCard order={order} />
          <AdminOnly>
            <RefundsCard order={order} />
          </AdminOnly>
          {order.returns && order.returns.length > 0 ? (
            <section className="adm-card" aria-labelledby="orr-h">
              <h2 className="adm-h2" id="orr-h">
                Returns
              </h2>
              <ul className="adm-list adm-list--rows">
                {order.returns.map((r) => (
                  <li key={r.number}>
                    <span className="tabular">{r.number}</span>
                    <StatusTag status={r.status} />
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
          <section className="adm-card" aria-labelledby="oa-h">
            <h2 className="adm-h2" id="oa-h">
              Ship to
            </h2>
            <Address a={order.shippingAddress} />
          </section>
          <section className="adm-card" aria-labelledby="ot-h">
            <h2 className="adm-h2" id="ot-h">
              Timeline
            </h2>
            <ol className="adm-timeline">
              {[...order.events].reverse().map((e, i) => (
                <li key={`${e.createdAt}-${i}`}>
                  <span className="adm-timeline__dot" aria-hidden="true" />
                  <div>
                    <p className="adm-timeline__status">{STATUS_LABEL[e.status] ?? e.status}</p>
                    <p className="adm-muted tabular">{formatDateTime(e.createdAt)}</p>
                    {e.note ? <p className="adm-timeline__note">{e.note}</p> : null}
                  </div>
                </li>
              ))}
            </ol>
          </section>
        </div>
      </div>

      <AdminOnly>
        <RefundDialog order={order} open={refunding} onClose={() => setRefunding(false)} />
      </AdminOnly>
      <ConfirmDialog
        open={confirmCancel}
        title={`Cancel order ${order.number}?`}
        body={<p>The customer's items go back into stock. This cannot be undone.</p>}
        noteLabel="Note (optional)"
        confirmLabel="Cancel order"
        cancelLabel="Keep order"
        destructive
        busy={move.isPending}
        onClose={() => setConfirmCancel(false)}
        onConfirm={(note) => run("cancelled", note)}
      />
    </>
  );
}

export function OrderDetailPage() {
  const { id } = useParams();
  const q = useAdminOrder(id);
  useDocumentTitle(q.data ? `Order ${q.data.number}` : "Order");
  return (
    <>
      <nav className="adm-crumb" aria-label="Breadcrumb">
        <GuardedLink to="/admin/orders" className="adm-link">
          Orders
        </GuardedLink>
        <span aria-hidden="true">/</span>
        <span aria-current="page" className="tabular">
          {q.data?.number ?? "Order"}
        </span>
      </nav>
      <header className="adm-head">
        <h1 className="adm-title tabular">{q.data ? `Order ${q.data.number}` : "Order"}</h1>
      </header>
      {q.isPending ? (
        <div className="adm-load" role="status" aria-label="Loading order">
          <Skeleton height={56} />
          <Skeleton height={260} />
        </div>
      ) : null}
      {q.isError ? <ErrorState error={q.error} onRetry={() => void q.refetch()} /> : null}
      {q.data ? <Detail order={q.data} /> : null}
    </>
  );
}
