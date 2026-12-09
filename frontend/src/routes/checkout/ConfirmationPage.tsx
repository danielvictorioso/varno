import { useEffect, useState } from "react";
import { Link, useParams, useSearchParams } from "react-router";
import { useOrder } from "@/api/hooks";
import { Button } from "@/components/primitives/Button";
import { Icon } from "@/components/primitives/Icon";
import { SweepLoader } from "@/components/primitives/SweepLoader";
import { useDocumentTitle } from "@/lib/useDocumentTitle";
import { OrderBody } from "@/routes/orders/OrdersPages";

export function ConfirmationPage() {
  const { number = "" } = useParams();
  const [params] = useSearchParams();
  const token = params.get("t");
  useDocumentTitle("Order confirmation");
  const [timedOut, setTimedOut] = useState(false);
  const [settledOnce, setSettledOnce] = useState(false);
  const q = useOrder(number, token, { poll: !settledOnce && !timedOut });
  const status = q.data?.status;
  const settled = !!status && status !== "pending_payment";
  if (settled && !settledOnce) setSettledOnce(true);
  useEffect(() => {
    if (settled) return;
    const t = window.setTimeout(() => setTimedOut(true), 20000);
    return () => window.clearTimeout(t);
  }, [settled]);

  return (
    <div className="container page page--narrow">
      {settled && q.data ? (
        status === "expired" || status === "cancelled" ? (
          <>
            <h1 className="page__title">This order wasn't completed</h1>
            <p className="page__lede">The reservation lapsed before payment arrived. Your cart is waiting if you'd like to try again.</p>
            <Link to="/cart" className="btn btn--primary">
              <span className="btn__label">Back to cart</span>
            </Link>
          </>
        ) : (
          <>
            <p className="confirm__tick">
              <Icon name="check" size={24} /> Payment received
            </p>
            <h1 className="page__title">Thank you for your order</h1>
            <p className="page__lede">A confirmation is on its way to {q.data.email}.</p>
            <OrderBody order={q.data} />
          </>
        )
      ) : timedOut ? (
        <div className="state" role="status">
          <h1 className="page__title">Payment received, confirmation is taking longer</h1>
          <p>Your order {number} is safe. Refresh in a moment to see its status.</p>
          <Button variant="secondary" onClick={() => { setTimedOut(false); void q.refetch(); }}>
            Refresh
          </Button>
        </div>
      ) : q.isError ? (
        <div className="state" role="alert">
          <h1 className="page__title">We couldn't load this order</h1>
          <p>{q.error.message}</p>
        </div>
      ) : (
        <div className="state state--center">
          <SweepLoader label="Confirming payment" size={40} />
          <h1 className="page__title">Confirming payment</h1>
          <p>This usually takes a few seconds.</p>
        </div>
      )}
    </div>
  );
}
