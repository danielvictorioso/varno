import { ProductImage } from "@/components/product/ProductImage";
import { Link } from "react-router";
import { useProducts } from "@/api/hooks";
import { Button } from "@/components/primitives/Button";
import { Drawer } from "@/components/primitives/Overlay";
import { CartLines, CartLinesSkeleton } from "@/features/cart/CartLines";
import { useCartUi } from "@/features/cart/CartUi";
import { useCart } from "@/features/cart/useCart";
import { formatMoney } from "@/lib/format";

export function CartDrawer() {
  const { drawerOpen, closeDrawer } = useCartUi();
  const cart = useCart();
  const data = cart.data;
  return (
    <Drawer open={drawerOpen} onClose={closeDrawer} label="Your cart" side="right">
      <div className="drawer">
        <h2 className="drawer__title">Your cart</h2>
        <div className="drawer__body">
          {cart.isPending ? (
            <CartLinesSkeleton />
          ) : cart.isError ? (
            <div className="state">
              <p>Couldn't load your cart.</p>
              <Button variant="secondary" size="sm" onClick={() => void cart.refetch()}>
                Try again
              </Button>
            </div>
          ) : data && data.lines.length > 0 ? (
            <CartLines cart={data} onNavigate={closeDrawer} />
          ) : (
            <EmptyCart onNavigate={closeDrawer} />
          )}
        </div>
        {data && data.lines.length > 0 ? (
          <div className="drawer__foot">
            <p className="drawer__sub">
              <span>Subtotal</span>
              <span className="tabular">{formatMoney(data.subtotalCents)}</span>
            </p>
            <p className="drawer__note">Shipping and total are confirmed at checkout.</p>
            <Link to="/checkout" className="btn btn--primary" onClick={closeDrawer}>
              <span className="btn__label">Checkout</span>
            </Link>
            <Link to="/cart" className="btn btn--quiet" onClick={closeDrawer}>
              <span className="btn__label">View cart</span>
            </Link>
          </div>
        ) : null}
      </div>
    </Drawer>
  );
}

export function EmptyCart({ onNavigate }: { onNavigate?: () => void }) {
  const featured = useProducts(undefined, 3);
  const items = featured.data?.pages[0]?.items ?? [];
  return (
    <div className="state">
      <h2 className="state__title">Your cart is empty</h2>
      <p>Pick something to start. Watches ship free over $250.</p>
      <Link to="/c/watches" className="btn btn--primary" onClick={onNavigate}>
        <span className="btn__label">Shop watches</span>
      </Link>
      {items.length > 0 ? (
        <ul className="mini-list">
          {items.map((p) => (
            <li key={p.id}>
              <Link to={`/p/${p.slug}`} onClick={onNavigate} className="mini">
                <ProductImage src={p.image?.url} alt={p.image?.alt ?? p.name} kind={p.kind} name={p.name} width={48} height={60} />
                <span className="clamp-2" title={p.name}>
                  {p.name}
                </span>
                <span className="tabular">{formatMoney(p.fromPriceCents)}</span>
              </Link>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
