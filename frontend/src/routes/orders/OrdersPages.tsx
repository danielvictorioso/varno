import { ProductImage } from "@/components/product/ProductImage";
import { Link, useParams, useSearchParams } from "react-router";
import { useMe, useOrder, useOrders } from "@/api/hooks";
import { AccountLayout } from "@/features/account/AccountLayout";
import { SectionHead } from "@/features/account/parts";
import { RETURN_STATUS_LABEL } from "@/features/care/api";
import { isReturnOpen, orderSteps } from "@/features/care/steps";
import { Timeline } from "@/features/care/Timeline";
import { TrackingPanel } from "@/features/care/TrackingPanel";
import { ApiError } from "@/api/errors";
import type { Order, OrderStatus } from "@/api/types";
import { Button } from "@/components/primitives/Button";
import { Skeleton } from "@/components/primitives/Skeleton";
import { countryName, formatDate, formatDateTime, formatDayMonth, formatMoney, STATUS_LABEL } from "@/lib/format";
import { useDocumentTitle } from "@/lib/useDocumentTitle";
import { NotFoundPage } from "@/routes/NotFoundPage";

export function StatusPill({ status }: { status: OrderStatus }) {
  return <span className={`pill pill--${status}`}>{STATUS_LABEL[status] ?? status}</span>;
}

/** The orders list; rendered inside the account layout, which handles the signed-out redirect. */
export function OrdersListPage() {
  useDocumentTitle("Orders");
  const me = useMe();
  const q = useOrders(!!me.data);
  const items = q.data?.pages.flatMap((p) => p.items) ?? [];
  return (
    <>
      <SectionHead title="Orders" />
      {me.isPending || q.isPending ? (
        <ul className="rows" aria-hidden="true">
          {[0, 1, 2].map((i) => (
            <li key={i} className="row">
              <Skeleton width="100%" height={48} />
            </li>
          ))}
        </ul>
      ) : q.isError ? (
        <div className="state" role="alert">
          <p>{q.error.message}</p>
          <Button variant="secondary" onClick={() => void q.refetch()}>
            Try again
          </Button>
        </div>
      ) : items.length === 0 ? (
        <div className="state">
          <h2>No orders yet</h2>
          <p>When you place an order it will show up here.</p>
          <Link to="/c/watches" className="btn btn--primary">
            <span className="btn__label">Shop watches</span>
          </Link>
        </div>
      ) : (
        <>
          <ul className="rows">
            {items.map((o) => (
              <li key={o.id}>
                <Link to={`/orders/${o.number}`} className="row row--link">
                  <span className="row__main">
                    <strong className="tabular">{o.number}</strong>
                    <span className="row__sub">
                      {formatDate(o.createdAt)} - {o.itemCount} {o.itemCount === 1 ? "item" : "items"}
                    </span>
                  </span>
                  <StatusPill status={o.status} />
                  <span className="tabular row__total">{formatMoney(o.totalCents)}</span>
                </Link>
              </li>
            ))}
          </ul>
          {q.hasNextPage ? (
            <div className="more">
              <Button variant="secondary" loading={q.isFetchingNextPage} onClick={() => void q.fetchNextPage()}>
                Show more
              </Button>
            </div>
          ) : null}
        </>
      )}
    </>
  );
}

export function OrderBody({ order }: { order: Order }) {
  const a = order.shippingAddress;
  const me = useMe();
  const steps = orderSteps(order);
  const canReturn = !!me.data && isReturnOpen(order);
  const unshipped = !order.shipment && (order.status === "paid" || order.status === "fulfilled");
  return (
    <>
      <div className="orderhead">
        <p className="tabular orderhead__num">{order.number}</p>
        <StatusPill status={order.status} />
      </div>
      <p className="muted orderhead__meta">Placed {formatDateTime(order.createdAt)} - {order.email}</p>
      {canReturn && order.returnableUntil ? (
        <div className="orderhead__return">
          <Link to={`/orders/${order.number}/return`} className="btn btn--secondary">
            <span className="btn__label">Request a return</span>
          </Link>
          <span className="muted">Returnable until {formatDayMonth(order.returnableUntil)}</span>
        </div>
      ) : null}
      <h2 className="pdp__h2">{order.shipment ? "Tracking" : "Timeline"}</h2>
      {unshipped ? <p className="muted trk__note">Not shipped yet. We'll email you the tracking number when it leaves.</p> : null}
      {order.shipment ? <TrackingPanel shipment={order.shipment} /> : null}
      <Timeline steps={steps} label="Order progress" />
      <h2 className="pdp__h2">Items</h2>
      <ul className="lines">
        {order.items.map((it) => (
          <li key={it.sku} className="line line--static">
            <Link to={`/p/${it.productSlug}`} className="line__img">
              <ProductImage src={it.image?.url} alt={it.image?.alt ?? it.productName} name={it.productName} width={72} height={90} loading="lazy" />
            </Link>
            <div className="line__body">
              <p className="line__name clamp-2" title={it.productName}>
                {it.productName}
              </p>
              <p className="line__variant">{it.variantName}</p>
              <p className="line__variant tabular">
                {it.quantity} x {formatMoney(it.unitPriceCents)}
              </p>
            </div>
            <p className="line__total tabular">{formatMoney(it.lineTotalCents)}</p>
          </li>
        ))}
      </ul>
      <dl className="totals">
        <div>
          <dt>Subtotal</dt>
          <dd className="tabular">{formatMoney(order.subtotalCents)}</dd>
        </div>
        <div>
          <dt>Shipping ({order.shippingMethod})</dt>
          <dd className="tabular">{order.shippingCents === 0 ? "Free" : formatMoney(order.shippingCents)}</dd>
        </div>
        <div className="totals__total">
          <dt>Total</dt>
          <dd className="tabular">{formatMoney(order.totalCents)}</dd>
        </div>
        {order.refundedCents > 0 ? (
          <div className="totals__refund">
            <dt>Refunded</dt>
            <dd className="tabular">-{formatMoney(order.refundedCents)}</dd>
          </div>
        ) : null}
      </dl>
      {order.returns.length > 0 ? (
        <>
          <h2 className="pdp__h2">Returns</h2>
          <ul className="rows">
            {order.returns.map((r) => (
              <li key={r.number}>
                {me.data ? (
                  <Link to={`/account/returns/${r.number}`} className="row row--link row--return">
                    <strong className="tabular">{r.number}</strong>
                    <span className="row__status">{RETURN_STATUS_LABEL[r.status] ?? r.status}</span>
                  </Link>
                ) : (
                  <span className="row row--return">
                    <strong className="tabular">{r.number}</strong>
                    <span className="row__status">{RETURN_STATUS_LABEL[r.status] ?? r.status}</span>
                  </span>
                )}
              </li>
            ))}
          </ul>
        </>
      ) : null}
      <h2 className="pdp__h2">Ships to</h2>
      <address className="address">
        {a.fullName}
        <br />
        {a.line1}
        {a.line2 ? (
          <>
            <br />
            {a.line2}
          </>
        ) : null}
        <br />
        {a.city}, {a.region} {a.postalCode}
        <br />
        {countryName(a.country)}
      </address>
    </>
  );
}

function OrderLoadError({ error, onRetry }: { error: Error; onRetry: () => void }) {
  return (
    <div className="state" role="alert">
      <p>{error.message}</p>
      <Button variant="secondary" onClick={onRetry}>
        Try again
      </Button>
    </div>
  );
}

/**
 * A signed-in customer reading their own order sits inside the account layout; a guest with an access token
 * (`?t=`) gets the standalone page.
 */
export function OrderDetailPage() {
  const { number = "" } = useParams();
  const [params] = useSearchParams();
  const token = params.get("t");
  useDocumentTitle(`Order ${number}`);
  const me = useMe();
  const q = useOrder(number, token);
  const inAccount = !token && !!me.data;
  if (q.isPending || (!token && me.isPending))
    return (
      <div className="container page page--narrow">
        <Skeleton width="40%" height={40} />
        <Skeleton width="100%" height={200} style={{ marginTop: 24 }} />
      </div>
    );
  if (q.isError && q.error instanceof ApiError && (q.error.status === 404 || q.error.status === 401)) return <NotFoundPage />;
  if (inAccount)
    return (
      <AccountLayout>
        <SectionHead title="Order" back={{ to: "/account/orders", label: "Orders" }} />
        {q.isError ? <OrderLoadError error={q.error} onRetry={() => void q.refetch()} /> : <OrderBody order={q.data} />}
      </AccountLayout>
    );
  if (q.isError)
    return (
      <div className="container page page--narrow">
        <OrderLoadError error={q.error} onRetry={() => void q.refetch()} />
      </div>
    );
  return (
    <div className="container page page--narrow">
      <h1 className="page__title">Order</h1>
      <OrderBody order={q.data} />
    </div>
  );
}
