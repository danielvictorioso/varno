import { useRef, useState, type FormEvent } from "react";
import { Link, Navigate, useParams } from "react-router";
import { ApiError } from "@/api/errors";
import { useMe, useOrder } from "@/api/hooks";
import type { NewReturn, Order, ReturnReason, ReturnRequest } from "@/api/types";
import { Button } from "@/components/primitives/Button";
import { Select, Textarea } from "@/components/primitives/Field";
import { Icon } from "@/components/primitives/Icon";
import { Skeleton } from "@/components/primitives/Skeleton";
import { ProductImage } from "@/components/product/ProductImage";
import { RETURN_REASON_LABEL, useCreateReturn } from "@/features/care/api";
import { isReturnOpen } from "@/features/care/steps";
import { formatDayMonth, formatMoney } from "@/lib/format";
import { useDocumentTitle } from "@/lib/useDocumentTitle";
import { NotFoundPage } from "@/routes/NotFoundPage";

const REASONS = Object.keys(RETURN_REASON_LABEL) as ReturnReason[];
export const NOTE_MAX = 500;

/** Quantity per order item id, only entries above zero and never above what is left to return. */
export function clampQuantities(order: Order, qty: Record<string, number>): Record<string, number> {
  const out: Record<string, number> = {};
  for (const it of order.items) {
    const q = Math.min(Math.max(0, Math.floor(qty[it.id] ?? 0)), it.returnableQuantity);
    if (q > 0) out[it.id] = q;
  }
  return out;
}

export function buildReturnBody(order: Order, qty: Record<string, number>, reason: ReturnReason, note: string): NewReturn {
  const items = Object.entries(clampQuantities(order, qty)).map(([orderItemId, quantity]) => ({ orderItemId, quantity }));
  const trimmed = note.trim();
  return { reason, ...(trimmed ? { note: trimmed } : {}), items };
}

function Stepper({ name, value, max, onChange }: { name: string; value: number; max: number; onChange: (n: number) => void }) {
  return (
    <div className="stepper" role="group" aria-label={`Quantity to return for ${name}`}>
      <button type="button" className="stepper__btn" aria-label={`Return fewer ${name}`} disabled={value <= 0} onClick={() => onChange(value - 1)}>
        <Icon name="minus" size={20} />
      </button>
      <output className="stepper__value tabular" aria-live="polite">
        {value}
      </output>
      <button type="button" className="stepper__btn" aria-label={`Return more ${name}`} disabled={value >= max} onClick={() => onChange(value + 1)}>
        <Icon name="plus" size={20} />
      </button>
    </div>
  );
}

function Confirmation({ ret, email }: { ret: ReturnRequest; email: string }) {
  return (
    <div className="rdone">
      <p className="confirm__tick">
        <Icon name="check" size={24} /> Return requested
      </p>
      <h1 className="page__title tabular">{ret.number}</h1>
      <p className="page__lede">We've got your request for order {ret.orderNumber} and sent a confirmation to {email}.</p>
      <h2 className="pdp__h2">What happens next</h2>
      <ol className="rnext">
        <li>We review the request and email you when it's approved.</li>
        <li>Once approved, send the items back to us.</li>
        <li>When they arrive, your refund goes to the original payment method.</li>
      </ol>
      <div className="actions">
        <Link to={`/account/returns/${ret.number}`} className="btn btn--primary">
          <span className="btn__label">View return</span>
        </Link>
        <Link to={`/orders/${ret.orderNumber}`} className="btn btn--quiet">
          <span className="btn__label">Back to order</span>
        </Link>
      </div>
    </div>
  );
}

export function ReturnFlowPage() {
  const { number = "" } = useParams();
  useDocumentTitle(`Return items from ${number}`);
  const me = useMe();
  const q = useOrder(number, null);
  const [done, setDone] = useState<ReturnRequest | null>(null);
  const create = useCreateReturn(number, setDone);
  const inFlight = useRef(false);
  const [qty, setQty] = useState<Record<string, number>>({});
  const [reason, setReason] = useState<ReturnReason | "">("");
  const [note, setNote] = useState("");
  const key = useRef(crypto.randomUUID());
  const bannerRef = useRef<HTMLParagraphElement>(null);

  if (me.isSuccess && !me.data) return <Navigate to={`/signin?next=${encodeURIComponent(`/orders/${number}/return`)}`} replace />;
  if (q.isPending || me.isPending)
    return (
      <div className="container page page--narrow">
        <Skeleton width="40%" height={40} />
        <Skeleton width="100%" height={240} style={{ marginTop: 24 }} />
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
  const order = q.data;
  if (done) {
    return (
      <div className="container page page--narrow">
        <Confirmation ret={done} email={order.email} />
      </div>
    );
  }

  const open = isReturnOpen(order);
  const back = (
    <Link to={`/orders/${order.number}`} className="rback">
      <Icon name="left" size={20} />
      <span>Order {order.number}</span>
    </Link>
  );
  if (!open) {
    const why =
      order.status !== "delivered"
        ? "Returns open once an order has been delivered."
        : order.items.every((it) => it.returnableQuantity === 0)
          ? "Everything on this order has already been returned."
          : "The return window for this order has closed.";
    return (
      <div className="container page page--narrow">
        {back}
        <div className="state">
          <h1 className="page__title">This order can't be returned</h1>
          <p>{why}</p>
          <Link to={`/orders/${order.number}`} className="btn btn--secondary">
            <span className="btn__label">Back to order</span>
          </Link>
        </div>
      </div>
    );
  }

  const chosen = clampQuantities(order, qty);
  const lines = order.items.filter((it) => chosen[it.id]);
  const units = lines.reduce((n, it) => n + (chosen[it.id] ?? 0), 0);
  const estimate = lines.reduce((n, it) => n + it.unitPriceCents * (chosen[it.id] ?? 0), 0);
  const ready = units > 0 && reason !== "";

  const err = create.error instanceof ApiError ? create.error : null;
  const notAllowed = err?.code === "return_not_allowed";
  const message = !err && create.error ? "Couldn't send your request. Check your connection and try again." : err ? (notAllowed ? "This return can't go ahead. The window may have closed, or some of these items were already returned." : (err.detail ?? err.title)) : null;

  const submit = (e: FormEvent) => {
    e.preventDefault();
    // The ref blocks a second submit in the same tick, before the pending state has rendered.
    if (!ready || create.isPending || inFlight.current) return;
    inFlight.current = true;
    create.mutate(
      { body: buildReturnBody(order, qty, reason, note), key: key.current },
      {
        onSettled: () => {
          inFlight.current = false;
        },
        onError: (error) => {
          // A stored 4xx is replayed for the same key, so a retry after one starts a new attempt.
          if (error instanceof ApiError && error.status >= 400 && error.status < 500) key.current = crypto.randomUUID();
          if (error instanceof ApiError && error.code === "return_not_allowed") void q.refetch();
          window.setTimeout(() => bannerRef.current?.focus(), 0);
        },
      },
    );
  };

  return (
    <div className="container page page--narrow">
      {back}
      <h1 className="page__title">Return items</h1>
      <p className="page__lede">Order {order.number}. Returnable until {formatDayMonth(order.returnableUntil as string)}.</p>
      <form className="rflow" onSubmit={submit} noValidate aria-busy={create.isPending}>
        {message ? (
          <p className="banner banner--error" role="alert" tabIndex={-1} ref={bannerRef}>
            {message}{" "}
            {notAllowed ? (
              <Link to={`/orders/${order.number}`} className="rflow__link">
                Back to order
              </Link>
            ) : null}
          </p>
        ) : null}
        <fieldset className="rstep" disabled={create.isPending}>
          <legend className="rstep__head">
            <span className="rstep__num tabular">1</span>
            <span className="rstep__title">Choose items</span>
          </legend>
          <ul className="lines rstep__body">
            {order.items.map((it) => (
              <li key={it.id} className={`line line--static rline${it.returnableQuantity === 0 ? " rline--off" : ""}`}>
                <span className="line__img">
                  <ProductImage src={it.image?.url} alt={it.image?.alt ?? it.productName} name={it.productName} width={72} height={90} loading="lazy" />
                </span>
                <div className="line__body">
                  <p className="line__name clamp-2" title={it.productName}>
                    {it.productName}
                  </p>
                  <p className="line__variant">{it.variantName}</p>
                  <p className="line__variant tabular">{it.returnableQuantity === 0 ? "Already returned" : `Up to ${it.returnableQuantity} of ${it.quantity}`}</p>
                </div>
                {it.returnableQuantity > 0 ? <Stepper name={it.productName} value={chosen[it.id] ?? 0} max={it.returnableQuantity} onChange={(n) => setQty((s) => ({ ...s, [it.id]: n }))} /> : null}
              </li>
            ))}
          </ul>
        </fieldset>
        <fieldset className="rstep" disabled={create.isPending}>
          <legend className="rstep__head">
            <span className="rstep__num tabular">2</span>
            <span className="rstep__title">Tell us why</span>
          </legend>
          <div className="rstep__body rstep__fields">
            <Select label="Reason" value={reason} onChange={(e) => setReason(e.target.value as ReturnReason | "")} required>
              <option value="">Choose a reason</option>
              {REASONS.map((r) => (
                <option key={r} value={r}>
                  {RETURN_REASON_LABEL[r]}
                </option>
              ))}
            </Select>
            <Textarea label="Note (optional)" rows={3} maxLength={NOTE_MAX} value={note} onChange={(e) => setNote(e.target.value)} hint={`${note.length}/${NOTE_MAX}`} />
          </div>
        </fieldset>
        <section className="rstep" aria-labelledby="rv-h">
          <h2 className="rstep__head" id="rv-h">
            <span className="rstep__num tabular">3</span>
            <span className="rstep__title">Review</span>
          </h2>
          <div className="rstep__body">
            {units === 0 ? (
              <p className="muted">Choose at least one item to continue.</p>
            ) : (
              <dl className="totals rreview">
                {lines.map((it) => (
                  <div key={it.id}>
                    <dt className="clamp-2">
                      {chosen[it.id]} x {it.productName}
                    </dt>
                    <dd className="tabular">{formatMoney(it.unitPriceCents * (chosen[it.id] ?? 0))}</dd>
                  </div>
                ))}
                <div>
                  <dt>Reason</dt>
                  <dd>{reason ? RETURN_REASON_LABEL[reason] : "Not chosen yet"}</dd>
                </div>
                <div className="totals__total">
                  <dt>Estimated refund</dt>
                  <dd className="tabular">{formatMoney(estimate)}</dd>
                </div>
              </dl>
            )}
            <p className="muted rreview__note">The final amount is confirmed when we receive the items.</p>
            <Button variant="primary" type="submit" loading={create.isPending} disabled={!ready || create.isPending}>
              Submit return request
            </Button>
          </div>
        </section>
      </form>
    </div>
  );
}
