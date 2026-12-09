import { useRef, useState, type FormEvent } from "react";
import {
  CARRIERS,
  SHIPMENT_EVENT_LABEL,
  useAdminReturns,
  useAddTrackingEvent,
  useIssueRefund,
  useShipOrder,
  type AdminOrderFull,
  type Carrier,
  type Refund,
  type ShipmentEventStatus,
} from "@/api/adminCare";
import { usePaymentsConfig } from "@/api/hooks";
import { isApiError } from "@/api/errors";
import { StatusTag } from "@/components/admin/parts";
import { Button } from "@/components/primitives/Button";
import { Input, Select, Textarea } from "@/components/primitives/Field";
import { Dialog } from "@/components/primitives/Overlay";
import { useToast } from "@/components/primitives/Toast";
import { formatDate, formatDateTime, titleCase } from "@/lib/format";

const usd = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });

/** Always two decimals, for the refund confirm label ("Refund $120.00"). */
export function money2(cents: number): string {
  return usd.format(cents / 100);
}

/** "120", "120.5" and "120.50" become cents; anything else, zero or negative, is null. */
export function parseDollars(input: string): number | null {
  const s = input.trim().replace(/^\$/, "");
  if (!/^\d+(\.\d{1,2})?$/.test(s)) return null;
  const cents = Math.round(Number.parseFloat(s) * 100);
  return cents > 0 ? cents : null;
}

export function refundableCents(order: Pick<AdminOrderFull, "totalCents" | "refundedCents">): number {
  return Math.max(0, order.totalCents - (order.refundedCents ?? 0));
}

const REFUNDABLE: AdminOrderFull["status"][] = ["paid", "fulfilled", "shipped", "delivered"];
export function canRefund(order: AdminOrderFull): boolean {
  return REFUNDABLE.includes(order.status) && refundableCents(order) > 0;
}

function describe(e: unknown, fallback: string): string {
  return isApiError(e) ? (e.detail ?? e.title) : fallback;
}

/* ---------- Shipping ---------- */

function ShipForm({ order }: { order: AdminOrderFull }) {
  const ship = useShipOrder(order.id);
  const toast = useToast();
  const [carrier, setCarrier] = useState<Carrier>("ups");
  const [tracking, setTracking] = useState("");
  const [eta, setEta] = useState("");
  const [errors, setErrors] = useState<{ tracking?: string; form?: string }>({});

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!tracking.trim()) {
      setErrors({ tracking: "Enter the tracking number." });
      return;
    }
    setErrors({});
    ship.mutate(
      { carrier, trackingNumber: tracking.trim(), estimatedDelivery: eta || undefined },
      {
        onSuccess: () => toast.show("Order shipped. The customer was emailed.", "success"),
        onError: (err) => {
          const field = isApiError(err) ? err.fieldMessage("trackingNumber") : undefined;
          setErrors(field ? { tracking: field } : { form: describe(err, "Could not ship the order.") });
        },
      },
    );
  };

  return (
    <form className="adm-miniform" noValidate onSubmit={submit} aria-label="Ship order">
      <div className="adm-grid-2">
        <Select label="Carrier" value={carrier} onChange={(e) => setCarrier(e.target.value as Carrier)}>
          {CARRIERS.map((c) => (
            <option key={c.value} value={c.value}>
              {c.label}
            </option>
          ))}
        </Select>
        <Input label="Tracking number" value={tracking} error={errors.tracking} autoComplete="off" onChange={(e) => { setTracking(e.target.value); setErrors({}); }} />
      </div>
      <Input label="Estimated delivery" type="date" value={eta} hint="Optional." onChange={(e) => setEta(e.target.value)} />
      {errors.form ? (
        <p className="field__error" role="alert">
          {errors.form}
        </p>
      ) : null}
      <div>
        <Button type="submit" variant="primary" loading={ship.isPending}>
          Ship order
        </Button>
      </div>
    </form>
  );
}

const EVENT_STATUSES: ShipmentEventStatus[] = ["in_transit", "out_for_delivery", "delivered", "exception", "label_created"];

function TrackingEventForm({ order }: { order: AdminOrderFull }) {
  const add = useAddTrackingEvent(order.id);
  const toast = useToast();
  const [status, setStatus] = useState<ShipmentEventStatus>("in_transit");
  const [location, setLocation] = useState("");
  const [note, setNote] = useState("");
  const [at, setAt] = useState("");
  const [error, setError] = useState<string | null>(null);

  return (
    <form
      className="adm-miniform"
      noValidate
      aria-label="Add tracking event"
      onSubmit={(e) => {
        e.preventDefault();
        setError(null);
        add.mutate(
          { status, location: location.trim() || undefined, note: note.trim() || undefined, occurredAt: at ? new Date(at).toISOString() : undefined },
          {
            onSuccess: () => {
              setLocation("");
              setNote("");
              setAt("");
              toast.show(status === "delivered" ? "Marked delivered." : "Tracking event added.", "success");
            },
            onError: (err) => setError(describe(err, "Could not add the event.")),
          },
        );
      }}
    >
      <h3 className="adm-h3">Add tracking event</h3>
      <div className="adm-grid-2">
        <Select label="Status" value={status} onChange={(e) => setStatus(e.target.value as ShipmentEventStatus)}>
          {EVENT_STATUSES.map((s) => (
            <option key={s} value={s}>
              {SHIPMENT_EVENT_LABEL[s]}
            </option>
          ))}
        </Select>
        <Input label="Location" value={location} hint="Optional." onChange={(e) => setLocation(e.target.value)} />
      </div>
      <div className="adm-grid-2">
        <Input label="Note" value={note} hint="Optional." onChange={(e) => setNote(e.target.value)} />
        <Input label="When" type="datetime-local" value={at} hint="Optional. Defaults to now." onChange={(e) => setAt(e.target.value)} />
      </div>
      {error ? (
        <p className="field__error" role="alert">
          {error}
        </p>
      ) : null}
      <div>
        <Button type="submit" variant="secondary" loading={add.isPending}>
          Add event
        </Button>
      </div>
    </form>
  );
}

export function ShipmentCard({ order }: { order: AdminOrderFull }) {
  const s = order.shipment;
  const open = order.status === "shipped";
  return (
    <section className="adm-card" aria-labelledby="os-h">
      <h2 className="adm-h2" id="os-h">
        Shipment
      </h2>
      {!s && order.status === "fulfilled" ? <ShipForm order={order} /> : null}
      {!s && order.status !== "fulfilled" ? (
        <p className="adm-muted">{order.status === "paid" ? "Not shipped yet. Pack the order first, then ship it here." : order.status === "shipped" || order.status === "delivered" ? "This order shipped without tracking details." : "Nothing to ship for this order."}</p>
      ) : null}
      {s ? (
        <>
          <dl className="adm-facts adm-facts--tight">
            <div>
              <dt>Carrier</dt>
              <dd>{CARRIERS.find((c) => c.value === s.carrier)?.label ?? s.carrier}</dd>
            </div>
            <div>
              <dt>Tracking</dt>
              <dd className="tabular adm-track" title={s.trackingNumber}>
                {s.trackingUrl ? (
                  <a className="adm-link" href={s.trackingUrl} target="_blank" rel="noreferrer">
                    {s.trackingNumber}
                  </a>
                ) : (
                  s.trackingNumber
                )}
              </dd>
            </div>
            <div>
              <dt>Estimated</dt>
              <dd>{s.estimatedDelivery ? formatDate(s.estimatedDelivery) : <span className="adm-muted">None</span>}</dd>
            </div>
          </dl>
          <ol className="adm-timeline" aria-label="Shipment timeline">
            {[...s.events].reverse().map((e, i) => (
              <li key={`${e.occurredAt}-${i}`}>
                <span className="adm-timeline__dot" aria-hidden="true" />
                <div>
                  <p className="adm-timeline__status">{SHIPMENT_EVENT_LABEL[e.status] ?? titleCase(e.status)}</p>
                  <p className="adm-muted tabular">
                    {formatDateTime(e.occurredAt)}
                    {e.location ? ` · ${e.location}` : ""}
                  </p>
                  {e.note ? <p className="adm-timeline__note">{e.note}</p> : null}
                </div>
              </li>
            ))}
          </ol>
          {open ? <TrackingEventForm order={order} /> : null}
        </>
      ) : null}
    </section>
  );
}

/* ---------- Refunds ---------- */

function RefundBody({ order, onClose }: { order: AdminOrderFull; onClose: () => void }) {
  const remainder = refundableCents(order);
  const issue = useIssueRefund(order.id);
  const toast = useToast();
  const payments = usePaymentsConfig();
  const returns = useAdminReturns("");
  const [amount, setAmount] = useState((remainder / 100).toFixed(2));
  const [reason, setReason] = useState("");
  const [returnId, setReturnId] = useState("");
  const [errors, setErrors] = useState<{ amount?: string; reason?: string; form?: string }>({});
  const key = useRef<string>(crypto.randomUUID());
  const fresh = () => {
    key.current = crypto.randomUUID();
  };

  const linkable = (returns.data?.pages.flatMap((p) => p.items) ?? []).filter((r) => r.orderNumber === order.number && (r.status === "approved" || r.status === "received"));
  const cents = parseDollars(amount);
  const provider = payments.data?.provider === "stripe" ? "Stripe test" : payments.data?.provider === "fake" ? "Fake" : null;

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const next: typeof errors = {};
    if (cents === null) next.amount = "Enter an amount above zero, like 120.00.";
    else if (cents > remainder) next.amount = `That is more than the ${money2(remainder)} left to refund.`;
    if (!reason.trim()) next.reason = "Give a reason for the refund.";
    setErrors(next);
    if (next.amount || next.reason || cents === null) return;
    issue.mutate(
      { amountCents: cents, reason: reason.trim(), returnId: returnId || undefined, idempotencyKey: key.current },
      {
        onSuccess: () => {
          toast.show(`Refunded ${money2(cents)}. The customer was emailed.`, "success");
          onClose();
        },
        onError: (err) => {
          fresh();
          if (isApiError(err) && err.code === "refund_exceeds") setErrors({ amount: err.detail ?? "That is more than the refundable remainder." });
          else if (isApiError(err) && err.code === "refund_failed") setErrors({ form: "The payment provider refused this refund, so nothing was returned to the customer. Check the provider, then try again." });
          else setErrors({ form: describe(err, "Could not issue the refund.") });
        },
      },
    );
  };

  return (
    <form className="adm-dialog adm-refund" noValidate onSubmit={submit}>
      <h2 className="adm-dialog__title">Refund order {order.number}</h2>
      <dl className="adm-facts adm-facts--tight">
        <div>
          <dt>Order total</dt>
          <dd className="tabular">{money2(order.totalCents)}</dd>
        </div>
        <div>
          <dt>Already refunded</dt>
          <dd className="tabular">{money2(order.refundedCents ?? 0)}</dd>
        </div>
        <div>
          <dt>Provider</dt>
          <dd>{provider ?? "Checking"}</dd>
        </div>
      </dl>
      <Input
        label="Amount (USD)"
        inputMode="decimal"
        className="tabular"
        value={amount}
        error={errors.amount}
        hint={`Up to ${money2(remainder)}.`}
        onChange={(e) => {
          setAmount(e.target.value);
          setErrors((x) => ({ ...x, amount: undefined, form: undefined }));
          fresh();
        }}
        data-autofocus
      />
      <Textarea
        label="Reason"
        rows={2}
        maxLength={280}
        value={reason}
        error={errors.reason}
        onChange={(e) => {
          setReason(e.target.value);
          setErrors((x) => ({ ...x, reason: undefined }));
          fresh();
        }}
      />
      {linkable.length > 0 ? (
        <Select
          label="Link a return"
          value={returnId}
          hint="Marks the return refunded."
          onChange={(e) => {
            setReturnId(e.target.value);
            fresh();
          }}
        >
          <option value="">No return</option>
          {linkable.map((r) => (
            <option key={r.id} value={r.id}>
              {r.number} ({titleCase(r.status)})
            </option>
          ))}
        </Select>
      ) : null}
      {errors.form ? (
        <p className="field__error" role="alert">
          {errors.form}
        </p>
      ) : null}
      <div className="adm-dialog__actions">
        <Button variant="secondary" onClick={onClose}>
          Cancel
        </Button>
        <Button type="submit" variant="destructive" className="btn--danger-solid" loading={issue.isPending}>
          {cents !== null && cents <= remainder ? `Refund ${money2(cents)}` : "Refund"}
        </Button>
      </div>
    </form>
  );
}

export function RefundDialog({ order, open, onClose }: { order: AdminOrderFull; open: boolean; onClose: () => void }) {
  return (
    <Dialog open={open} onClose={onClose} label={`Refund order ${order.number}`}>
      <RefundBody order={order} onClose={onClose} />
    </Dialog>
  );
}

function RefundRow({ r }: { r: Refund }) {
  return (
    <li>
      <span className="tabular">{money2(r.amountCents)}</span>
      <span className="adm-picker__name">
        <span className="adm-cell-wrap">{r.reason}</span>
        <span className="adm-sku">
          {formatDateTime(r.createdAt)} · {r.provider === "stripe" ? "Stripe test" : "Fake"}
          {r.returnNumber ? ` · Return ${r.returnNumber}` : ""}
        </span>
      </span>
      <StatusTag status={r.status} />
    </li>
  );
}

export function RefundsCard({ order }: { order: AdminOrderFull }) {
  const refunds = order.refunds ?? [];
  return (
    <section className="adm-card" aria-labelledby="orf-h">
      <h2 className="adm-h2" id="orf-h">
        Refunds
      </h2>
      {refunds.length === 0 ? (
        <p className="adm-muted">No refunds on this order.</p>
      ) : (
        <>
          <ul className="adm-list adm-list--refunds">
            {refunds.map((r) => (
              <RefundRow key={r.id} r={r} />
            ))}
          </ul>
          <p className="adm-muted tabular">
            Refunded {money2(order.refundedCents)} of {money2(order.totalCents)}.
          </p>
        </>
      )}
    </section>
  );
}
