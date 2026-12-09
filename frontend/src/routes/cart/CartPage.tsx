import { Link } from "react-router";
import { Button } from "@/components/primitives/Button";
import { EmptyCart } from "@/features/cart/CartDrawer";
import { CartLines, CartLinesSkeleton } from "@/features/cart/CartLines";
import { useCart } from "@/features/cart/useCart";
import { formatMoney } from "@/lib/format";
import { useDocumentTitle } from "@/lib/useDocumentTitle";

export function CartPage() {
  useDocumentTitle("Cart");
  const cart = useCart();
  const data = cart.data;
  const remaining = data ? Math.max(0, data.freeShippingThresholdCents - data.subtotalCents) : 0;
  return (
    <div className="container page">
      <h1 className="page__title">Cart</h1>
      {cart.isPending ? (
        <CartLinesSkeleton />
      ) : cart.isError ? (
        <div className="state">
          <h2>Couldn't load your cart</h2>
          <p>{cart.error.message}</p>
          <Button variant="secondary" onClick={() => void cart.refetch()}>
            Try again
          </Button>
        </div>
      ) : !data || data.lines.length === 0 ? (
        <EmptyCart />
      ) : (
        <div className="split">
          <CartLines cart={data} />
          <aside className="summary" aria-label="Order summary">
            <h2 className="summary__title">Summary</h2>
            <p className="summary__row">
              <span>Subtotal</span>
              <span className="tabular">{formatMoney(data.subtotalCents)}</span>
            </p>
            <p className="summary__note">
              {remaining > 0 ? `${formatMoney(remaining)} more for free standard shipping.` : "Standard shipping is free on this order."}
            </p>
            <Link to="/checkout" className="btn btn--primary">
              <span className="btn__label">Checkout</span>
            </Link>
            <Link to="/c/watches" className="btn btn--quiet">
              <span className="btn__label">Keep shopping</span>
            </Link>
          </aside>
        </div>
      )}
    </div>
  );
}
