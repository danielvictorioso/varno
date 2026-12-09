import { ProductImage } from "@/components/product/ProductImage";
import { Link, Navigate, useParams, useSearchParams } from "react-router";
import { useMe, useOrder, useOrders } from "@/api/hooks";
import { ApiError } from "@/api/errors";
import type { Order, OrderStatus } from "@/api/types";
import { Button } from "@/components/primitives/Button";
import { Skeleton } from "@/components/primitives/Skeleton";
import { countryName, formatDate, formatDateTime, formatMoney, STATUS_LABEL } from "@/lib/format";
import { useDocumentTitle } from "@/lib/useDocumentTitle";
import { NotFoundPage } from "@/routes/NotFoundPage";

export function StatusPill({ status }: { status: OrderStatus }) {
  return <span className={`pill pill--${status}`}>{STATUS_LABEL[status] ?? status}</span>;
}

export function OrdersListPage() {
  useDocumentTitle("Orders");
  const me = useMe();
  const q = useOrders(!!me.data);
  if (me.isSuccess && !me.data) return <Navigate to="/signin?next=/account/orders" replace />;
  const items = q.data?.pages.flatMap((p) => p.items) ?? [];
  return (
    <div className="container page page--narrow">
      <h1 className="page__title">Orders</h1>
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
    </div>
  );
}

export function OrderBody({ order }: { order: Order }) {
  const a = order.shippingAddress;
  return (
    <>
      <div className="orderhead">
        <p className="tabular orderhead__num">{order.number}</p>
        <StatusPill status={order.status} />
      </div>
      <p className="muted">Placed {formatDateTime(order.createdAt)} - {order.email}</p>
      <h2 className="pdp__h2">Timeline</h2>
      <ol className="timeline">
        {order.events.map((e, i) => (
          <li key={i} className={`timeline__item${i === order.events.length - 1 ? " timeline__item--now" : ""}`}>
            <span className="timeline__dot" aria-hidden="true" />
            <span>
              <strong>{STATUS_LABEL[e.status] ?? e.status}</strong>
              {e.note ? <span className="muted"> - {e.note}</span> : null}
              <span className="timeline__time">{formatDateTime(e.createdAt)}</span>
            </span>
          </li>
        ))}
      </ol>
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
      </dl>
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

export function OrderDetailPage() {
  const { number = "" } = useParams();
  const [params] = useSearchParams();
  const token = params.get("t");
  useDocumentTitle(`Order ${number}`);
  const q = useOrder(number, token);
  if (q.isPending)
    return (
      <div className="container page page--narrow">
        <Skeleton width="40%" height={40} />
        <Skeleton width="100%" height={200} style={{ marginTop: 24 }} />
      </div>
    );
  if (q.isError) {
    if (q.error instanceof ApiError && (q.error.status === 404 || q.error.status === 401)) return <NotFoundPage />;
    return (
      <div className="container page page--narrow">
        <div className="state" role="alert">
          <p>{q.error.message}</p>
          <Button variant="secondary" onClick={() => void q.refetch()}>
            Try again
          </Button>
        </div>
      </div>
    );
  }
  return (
    <div className="container page page--narrow">
      <h1 className="page__title">Order</h1>
      <OrderBody order={q.data} />
    </div>
  );
}
