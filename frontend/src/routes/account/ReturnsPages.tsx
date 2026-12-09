import { useState } from "react";
import { Link, useParams } from "react-router";
import { ApiError, describeError } from "@/api/errors";
import { Button } from "@/components/primitives/Button";
import { Skeleton } from "@/components/primitives/Skeleton";
import { ProductImage } from "@/components/product/ProductImage";
import { SectionHead } from "@/features/account/parts";
import { RETURN_REASON_LABEL, RETURN_STATUS_LABEL, useCancelReturn, useReturn, useReturns } from "@/features/care/api";
import { returnSteps } from "@/features/care/steps";
import { Timeline } from "@/features/care/Timeline";
import { formatDate, formatMoney } from "@/lib/format";
import { useDocumentTitle } from "@/lib/useDocumentTitle";
import { NotFoundPage } from "@/routes/NotFoundPage";

/** `/account/returns`: one hairline row per return with its status as plain text. */
export function ReturnsListPage() {
  useDocumentTitle("Returns");
  const q = useReturns();
  const items = q.data?.pages.flatMap((p) => p.items) ?? [];
  return (
    <>
      <SectionHead title="Returns" />
      {q.isPending ? (
        <ul className="rows" aria-hidden="true">
          {[0, 1, 2].map((i) => (
            <li key={i} className="row">
              <Skeleton width="100%" height={48} />
            </li>
          ))}
        </ul>
      ) : q.isError ? (
        <div className="state" role="alert">
          <p>{describeError(q.error)}</p>
          <Button variant="secondary" onClick={() => void q.refetch()}>
            Try again
          </Button>
        </div>
      ) : items.length === 0 ? (
        <div className="state">
          <h3>No returns</h3>
          <p>If something isn't right, you can start a return from a delivered order.</p>
          <Link to="/account/orders" className="btn btn--secondary">
            <span className="btn__label">View orders</span>
          </Link>
        </div>
      ) : (
        <>
          <ul className="rows">
            {items.map((r) => (
              <li key={r.id}>
                <Link to={`/account/returns/${r.number}`} className="row row--link row--return">
                  <span className="row__main">
                    <strong className="tabular">{r.number}</strong>
                    <span className="row__sub">
                      Order {r.orderNumber} - {formatDate(r.createdAt)}
                    </span>
                  </span>
                  <span className="row__status">{RETURN_STATUS_LABEL[r.status] ?? r.status}</span>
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

/** `/account/returns/:number`: status timeline, what is being returned, and Cancel while still `requested`. */
export function ReturnDetailPage() {
  const { number = "" } = useParams();
  useDocumentTitle(`Return ${number}`);
  const q = useReturn(number);
  const cancel = useCancelReturn(number);
  const [confirming, setConfirming] = useState(false);
  const back = { to: "/account/returns", label: "Returns" };
  if (q.isPending)
    return (
      <>
        <SectionHead title="Return" back={back} />
        <Skeleton width="40%" height={32} />
        <Skeleton width="100%" height={180} style={{ marginTop: 24 }} />
      </>
    );
  if (q.isError) {
    if (q.error instanceof ApiError && (q.error.status === 404 || q.error.status === 401)) return <NotFoundPage />;
    return (
      <>
        <SectionHead title="Return" back={back} />
        <div className="state" role="alert">
          <p>{describeError(q.error)}</p>
          <Button variant="secondary" onClick={() => void q.refetch()}>
            Try again
          </Button>
        </div>
      </>
    );
  }
  const r = q.data;
  const cancelError = cancel.error instanceof ApiError ? (cancel.error.detail ?? cancel.error.title) : cancel.error ? "Couldn't cancel this return. Try again." : null;
  return (
    <>
      <SectionHead title="Return" back={back} />
      <div className="orderhead">
        <p className="tabular orderhead__num">{r.number}</p>
        <span className="row__status">{RETURN_STATUS_LABEL[r.status] ?? r.status}</span>
      </div>
      <p className="muted orderhead__meta">
        For order{" "}
        <Link to={`/orders/${r.orderNumber}`} className="tabular">
          {r.orderNumber}
        </Link>{" "}
        - requested {formatDate(r.createdAt)}
      </p>
      <h2 className="pdp__h2">Progress</h2>
      <Timeline steps={returnSteps(r)} label="Return progress" />
      {r.resolutionNote ? (
        <p className="rnote">
          <strong>Note from Varno</strong>
          <span>{r.resolutionNote}</span>
        </p>
      ) : null}
      <h2 className="pdp__h2">Items</h2>
      <ul className="lines">
        {r.items.map((it) => (
          <li key={it.orderItemId} className="line line--static">
            <span className="line__img">
              <ProductImage src={it.image?.url} alt={it.image?.alt ?? it.productName} name={it.productName} width={72} height={90} loading="lazy" />
            </span>
            <div className="line__body">
              <p className="line__name clamp-2" title={it.productName}>
                {it.productName}
              </p>
              <p className="line__variant">{it.variantName}</p>
              <p className="line__variant tabular">Quantity {it.quantity}</p>
            </div>
            <p className="line__total tabular">{formatMoney(it.unitPriceCents * it.quantity)}</p>
          </li>
        ))}
      </ul>
      <dl className="totals">
        <div>
          <dt>Reason</dt>
          <dd>{RETURN_REASON_LABEL[r.reason] ?? r.reason}</dd>
        </div>
        {r.note ? (
          <div>
            <dt>Your note</dt>
            <dd className="rnote__text">{r.note}</dd>
          </div>
        ) : null}
        {r.status === "refunded" || r.refundCents > 0 ? (
          <div className="totals__total">
            <dt>Refund</dt>
            <dd className="tabular">{formatMoney(r.refundCents)}</dd>
          </div>
        ) : null}
      </dl>
      {r.status === "requested" ? (
        <div className="rcancel">
          {confirming ? (
            <>
              <p>Cancel this return request? You can start a new one while the order is still returnable.</p>
              <div className="actions">
                <Button variant="destructive" loading={cancel.isPending} onClick={() => cancel.mutate(undefined, { onSuccess: () => setConfirming(false) })}>
                  Cancel return
                </Button>
                <Button variant="quiet" disabled={cancel.isPending} onClick={() => setConfirming(false)}>
                  Keep it
                </Button>
              </div>
            </>
          ) : (
            <Button variant="destructive" onClick={() => setConfirming(true)}>
              Cancel return
            </Button>
          )}
          {cancelError ? (
            <p className="banner banner--error" role="alert">
              {cancelError}
            </p>
          ) : null}
        </div>
      ) : null}
    </>
  );
}
