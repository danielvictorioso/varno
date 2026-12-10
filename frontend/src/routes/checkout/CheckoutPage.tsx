import { ProductImage } from "@/components/product/ProductImage";
import { useQueryClient } from "@tanstack/react-query";
import { lazy, Suspense, useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { Link, Navigate, useNavigate } from "react-router";
import { api } from "@/api/client";
import { ApiError } from "@/api/errors";
import { useMe } from "@/api/hooks";
import type { CheckoutResponse, Order, ShippingMethod } from "@/api/types";
import { Button } from "@/components/primitives/Button";
import { Icon } from "@/components/primitives/Icon";
import { Input, Select } from "@/components/primitives/Field";
import { Skeleton } from "@/components/primitives/Skeleton";
import { SweepLoader } from "@/components/primitives/SweepLoader";
import { useAddresses } from "@/features/account/api";
import { AddressPicker, NEW_ADDRESS, pickAddress, toShipping } from "@/features/care/AddressPicker";
import { CART_KEY, useCart } from "@/features/cart/useCart";
import { formatMoney } from "@/lib/format";
import { useDocumentTitle } from "@/lib/useDocumentTitle";
import { ReservationTimer } from "@/routes/checkout/ReservationTimer";
import { checkoutKey, clearCheckout, freshKey, loadOrder, saveOrder, shippingCents } from "@/routes/checkout/session";

const StripePayment = lazy(() => import("@/routes/checkout/StripePayment"));

const COUNTRIES: [string, string][] = [
  ["US", "United States"],
  ["CA", "Canada"],
  ["GB", "United Kingdom"],
  ["DE", "Germany"],
  ["FR", "France"],
  ["AU", "Australia"],
];

type Form = { email: string; fullName: string; line1: string; line2: string; city: string; region: string; postalCode: string; country: string; phone: string };
const EMPTY: Form = { email: "", fullName: "", line1: "", line2: "", city: "", region: "", postalCode: "", country: "US", phone: "" };

function Summary({ shipping, total }: { shipping: number; total: number }) {
  const cart = useCart();
  const c = cart.data;
  const [open, setOpen] = useState(false);
  return (
    <aside className={`summary summary--collapsible${open ? " summary--open" : ""}`} aria-label="Order summary">
      <button type="button" className="summary__toggle" aria-expanded={open} aria-controls="summary-body" onClick={() => setOpen((o) => !o)}>
        <span>{open ? "Hide order summary" : "Show order summary"}</span>
        <span className="tabular">{formatMoney(total)}</span>
        <Icon name="down" size={20} className="summary__chev" />
      </button>
      <h2 className="summary__title">Summary</h2>
      <div id="summary-body" className="summary__body">
      {c ? (
        <ul className="mini-lines">
          {c.lines.map((l) => (
            <li key={l.id}>
              <ProductImage src={l.image?.url} alt="" name={l.productName} width={48} height={60} />
              <span className="mini-lines__name">
                <span className="clamp-2" title={l.productName}>
                  {l.productName}
                </span>
                <span className="line__variant">
                  {l.variantName} x {l.quantity}
                </span>
              </span>
              <span className="tabular">{formatMoney(l.lineTotalCents)}</span>
            </li>
          ))}
        </ul>
      ) : (
        <Skeleton width="100%" height={80} />
      )}
      <dl className="totals">
        <div>
          <dt>Subtotal</dt>
          <dd className="tabular">{c ? formatMoney(c.subtotalCents) : "-"}</dd>
        </div>
        <div>
          <dt>Shipping</dt>
          <dd className="tabular">{shipping === 0 ? "Free" : formatMoney(shipping)}</dd>
        </div>
        <div className="totals__total">
          <dt>Total</dt>
          <dd className="tabular">{formatMoney(total)}</dd>
        </div>
      </dl>
      <p className="summary__note">Prices include tax.</p>
      </div>
    </aside>
  );
}

function FakePayment({ order, onPaid, onExpired }: { order: CheckoutResponse; onPaid: () => void; onExpired: () => void }) {
  const [card, setCard] = useState("");
  const [exp, setExp] = useState("");
  const [cvc, setCvc] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await api<Order>(`/payments/fake/${order.orderId}`, { method: "POST", body: { accessToken: order.accessToken, cardNumber: card.replace(/\D/g, "") } });
      onPaid();
    } catch (err) {
      if (err instanceof ApiError && err.code === "reservation_expired") onExpired();
      else if (err instanceof ApiError && err.code === "payment_declined") setError("Your card was declined. Try a different card.");
      else setError(err instanceof ApiError ? (err.detail ?? err.title) : "Payment failed. Try again.");
    } finally {
      setBusy(false);
    }
  };
  return (
    <form className="form" onSubmit={(e) => void submit(e)} noValidate>
      <fieldset className="cardgroup" disabled={busy}>
        <legend>Card details</legend>
        <Input
          label="Card number"
          inputMode="numeric"
          autoComplete="cc-number"
          placeholder="4242 4242 4242 4242"
          value={card}
          onChange={(e) => setCard(e.target.value)}
          error={error ?? undefined}
        />
        <div className="form__pair form__pair--tight">
          <Input label="Expiry" inputMode="numeric" autoComplete="cc-exp" placeholder="MM / YY" maxLength={7} value={exp} onChange={(e) => setExp(e.target.value)} />
          <Input label="CVC" inputMode="numeric" autoComplete="cc-csc" placeholder="123" maxLength={4} value={cvc} onChange={(e) => setCvc(e.target.value)} />
        </div>
        <p className="field__hint">Test mode. Use 4242 4242 4242 4242 to pay or 4000 0000 0000 0002 to see a decline. Expiry and CVC can be anything.</p>
      </fieldset>
      <Button variant="primary" type="submit" loading={busy} disabled={card.replace(/\D/g, "").length < 12}>
        Pay {formatMoney(order.totalCents)}
      </Button>
    </form>
  );
}

/** Field-specific wording for the generic "required" message the API sends. */
const REQUIRED: Record<string, string> = {
  email: "Enter the email address for your receipt.",
  fullName: "Enter the name for the delivery.",
  line1: "Enter a street address.",
  city: "Enter a city.",
  region: "Enter a state or region.",
  postalCode: "Enter a postal code.",
  country: "Choose a country.",
};

const keepFieldVisible = (e: React.FocusEvent<HTMLFormElement>) => {
  const el = e.target;
  if (!(el instanceof HTMLInputElement || el instanceof HTMLSelectElement || el instanceof HTMLTextAreaElement)) return;
  if (el instanceof HTMLInputElement && (el.type === "radio" || el.type === "checkbox")) return;
  if (!window.matchMedia("(max-width: 767px)").matches) return;
  // Wait for the soft keyboard to settle, then centre the field above it.
  window.setTimeout(() => el.scrollIntoView({ block: "center", behavior: "auto" }), 250);
};

export function CheckoutPage() {
  useDocumentTitle("Checkout");
  const navigate = useNavigate();
  const qc = useQueryClient();
  const cart = useCart();
  const me = useMe();
  const saved = useAddresses(!!me.data);
  const [addrChoice, setAddrChoice] = useState<string | null>(null);
  const [order, setOrder] = useState<CheckoutResponse | null>(() => loadOrder());
  const [form, setForm] = useState<Form>(EMPTY);
  const [method, setMethod] = useState<ShippingMethod>("standard");
  const [error, setError] = useState<ApiError | null>(null);
  const fe = (field: string): string | undefined => {
    const m = error?.fieldMessage(field);
    if (m === "This field is required.") return REQUIRED[field] ?? m;
    if (field === "email" && m && !email.trim()) return REQUIRED.email;
    if (field === "email" && m && /valid|format/i.test(m)) return "Enter an email address like name@example.com.";
    return m;
  };
  const [busy, setBusy] = useState(false);
  const [expired, setExpired] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);
  const bannerRef = useRef<HTMLParagraphElement>(null);
  const payHeading = useRef<HTMLHeadingElement>(null);
  const hasOrder = order !== null;

  useEffect(() => {
    if (!error) return;
    const target = formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]') ?? bannerRef.current;
    if (!target) return;
    target.scrollIntoView({ block: "center" });
    target.focus({ preventScroll: true });
  }, [error]);

  useEffect(() => {
    if (!hasOrder) return;
    window.scrollTo({ top: 0 });
    payHeading.current?.focus({ preventScroll: true });
  }, [hasOrder]);

  const set = (k: keyof Form) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const savedList = saved.data ?? [];
  const picked = pickAddress(savedList, addrChoice);
  const prefill = me.data?.email;
  const email = form.email || prefill || "";

  const onExpire = useCallback(() => {
    clearCheckout();
    setExpired(true);
  }, []);

  if (cart.isPending) {
    return (
      <div className="container page">
        <h1 className="page__title">Checkout</h1>
        <Skeleton width="100%" height={320} />
      </div>
    );
  }
  if (cart.isError) {
    return (
      <div className="container page">
        <div className="state" role="alert">
          <p>{cart.error.message}</p>
          <Button variant="secondary" onClick={() => void cart.refetch()}>
            Try again
          </Button>
        </div>
      </div>
    );
  }
  const c = cart.data;
  if (!order && !expired && c.lines.length === 0) return <Navigate to="/cart" replace />;

  const ship = order ? order.totalCents - c.subtotalCents : shippingCents(method, c.subtotalCents, c.freeShippingThresholdCents);
  const total = order ? order.totalCents : c.subtotalCents + ship;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const res = await api<CheckoutResponse>("/checkout", {
        method: "POST",
        headers: { "Idempotency-Key": checkoutKey() },
        body: {
          email,
          shippingMethod: method,
          shippingAddress: picked ? toShipping(picked) : { fullName: form.fullName, line1: form.line1, ...(form.line2 ? { line2: form.line2 } : {}), city: form.city, region: form.region, postalCode: form.postalCode, country: form.country, ...(form.phone ? { phone: form.phone } : {}) },
        },
      });
      saveOrder(res);
      setOrder(res);
    } catch (err) {
      const apiErr = err instanceof ApiError ? err : null;
      // A stored 4xx is replayed for the same key, so always start a new attempt after one.
      if (apiErr && apiErr.status >= 400 && apiErr.status < 500) freshKey();
      if (apiErr?.code === "cart_empty") {
        navigate("/cart", { replace: true });
        return;
      }
      if (apiErr && ["price_changed", "out_of_stock"].includes(apiErr.code)) await qc.invalidateQueries({ queryKey: CART_KEY });
      setError(apiErr ?? new ApiError({ status: 0, code: "unknown", title: "Something went wrong" }));
    } finally {
      setBusy(false);
    }
  };

  const paid = () => {
    const o = order;
    clearCheckout();
    void qc.invalidateQueries({ queryKey: CART_KEY });
    if (o) navigate(`/checkout/confirmation/${o.number}?t=${encodeURIComponent(o.accessToken)}`, { replace: true });
  };

  const banner = (() => {
    if (!error || error.errors.length > 0 && error.code === "validation_failed") return null;
    if (error.code === "price_changed") return "Some prices changed. We've updated your cart; review the totals and place the order again.";
    if (error.code === "out_of_stock") {
      const names = error.errors.map((x) => c.lines.find((l) => l.variantId === x.variantId || l.variantId === x.field)).filter((l) => !!l).map((l) => `${l.productName} (${l.variantName})`);
      return `Some items are no longer available in that quantity${names.length ? `: ${names.join(", ")}` : ""}. Adjust your cart and try again.`;
    }
    return error.detail ?? error.title;
  })();

  if (expired) {
    return (
      <div className="container page page--narrow">
        <div className="state" role="alert">
          <h1 className="page__title">Your reservation expired</h1>
          <p>We released the items after 15 minutes. Your cart is still here.</p>
          <Button
            variant="primary"
            onClick={() => {
              setExpired(false);
              setOrder(null);
              setError(null);
              setForm(EMPTY);
              void qc.invalidateQueries({ queryKey: CART_KEY });
              navigate("/cart", { replace: true });
            }}
          >
            Start again
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="container page">
      <h1 className="page__title">Checkout</h1>
      <div className="split split--checkout">
        <div>
          {order ? (
            <section aria-labelledby="pay-h">
              <ReservationTimer expiresAt={order.reservationExpiresAt} onExpire={onExpire} />
              <h2 id="pay-h" className="pdp__h2" ref={payHeading} tabIndex={-1}>
                Payment
              </h2>
              {order.provider === "fake" ? (
                <FakePayment order={order} onPaid={paid} onExpired={onExpire} />
              ) : order.clientSecret && order.publishableKey ? (
                <Suspense fallback={<SweepLoader label="Loading payment form" />}>
                  <StripePayment publishableKey={order.publishableKey} clientSecret={order.clientSecret} returnUrl={`${window.location.origin}/checkout/confirmation/${order.number}?t=${encodeURIComponent(order.accessToken)}`} />
                </Suspense>
              ) : (
                <p className="banner banner--error">Payments are unavailable right now. Please try again shortly.</p>
              )}
              <p className="form__alt">
                <Link to="/cart">Back to cart</Link>
              </p>
            </section>
          ) : (
            <form ref={formRef} className="form" onFocus={keepFieldVisible} onSubmit={(e) => void submit(e)} noValidate aria-busy={busy}>
              {banner ? (
                <p className="banner banner--error" role="alert" tabIndex={-1} ref={bannerRef}>
                  {banner}
                </p>
              ) : null}
              <fieldset className="fieldset" disabled={busy}>
                <legend>Contact</legend>
                <Input label="Email" type="email" autoComplete="email" value={email} onChange={set("email")} error={fe("email")} required />
              </fieldset>
              <fieldset className="fieldset" disabled={busy}>
                <legend>Shipping address</legend>
                {savedList.length > 0 ? <AddressPicker addresses={savedList} value={picked?.id ?? NEW_ADDRESS} onChange={setAddrChoice} /> : null}
                {picked ? null : (
                  <>
                <Input label="Full name" autoComplete="name" value={form.fullName} onChange={set("fullName")} error={fe("fullName")} required />
                <Input label="Address" autoComplete="address-line1" value={form.line1} onChange={set("line1")} error={fe("line1")} required />
                <Input label="Apartment, suite (optional)" autoComplete="address-line2" value={form.line2} onChange={set("line2")} error={fe("line2")} />
                <div className="form__pair">
                  <Input label="City" autoComplete="address-level2" value={form.city} onChange={set("city")} error={fe("city")} required />
                  <Input label="State or region" autoComplete="address-level1" value={form.region} onChange={set("region")} error={fe("region")} required />
                </div>
                <div className="form__pair">
                  <Input label="Postal code" autoComplete="postal-code" value={form.postalCode} onChange={set("postalCode")} error={fe("postalCode")} required />
                  <Select label="Country" autoComplete="country" value={form.country} onChange={set("country")} error={fe("country")}>
                    {COUNTRIES.map(([v, n]) => (
                      <option key={v} value={v}>
                        {n}
                      </option>
                    ))}
                  </Select>
                </div>
                <Input label="Phone (optional)" type="tel" autoComplete="tel" value={form.phone} onChange={set("phone")} error={fe("phone")} />
                  </>
                )}
              </fieldset>
              <fieldset className="fieldset" disabled={busy}>
                <legend>Shipping method</legend>
                {(["standard", "express"] as const).map((m) => (
                  <label key={m} className={`radio${method === m ? " radio--on" : ""}`}>
                    <input type="radio" name="method" value={m} checked={method === m} onChange={() => setMethod(m)} />
                    <span className="radio__text">
                      <strong>{m === "standard" ? "Standard" : "Express"}</strong>
                      <span className="muted">{m === "standard" ? "3 to 5 business days" : "1 to 2 business days"}</span>
                    </span>
                    <span className="tabular">{shippingCents(m, c.subtotalCents, c.freeShippingThresholdCents) === 0 ? "Free" : formatMoney(shippingCents(m, c.subtotalCents, c.freeShippingThresholdCents))}</span>
                  </label>
                ))}
              </fieldset>
              <Button variant="primary" type="submit" loading={busy}>
                Continue to payment
              </Button>
            </form>
          )}
        </div>
        <Summary shipping={ship} total={total} />
      </div>
    </div>
  );
}
