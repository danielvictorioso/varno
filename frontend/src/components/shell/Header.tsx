import { AnimatePresence, motion } from "motion/react";
import { useState } from "react";
import { Link, NavLink } from "react-router";
import { useCategories, useMe } from "@/api/hooks";
import { Icon } from "@/components/primitives/Icon";
import { Drawer } from "@/components/primitives/Overlay";
import { useToast } from "@/components/primitives/Toast";
import { useCartUi } from "@/features/cart/CartUi";
import { useCart } from "@/features/cart/useCart";

function Count({ n }: { n: number }) {
  return (
    <span className="cart-count" aria-hidden="true">
      <AnimatePresence mode="popLayout" initial={false}>
        <motion.span key={n} initial={{ y: "70%", opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: "-70%", opacity: 0 }} transition={{ duration: 0.18, ease: [0.2, 0.8, 0.2, 1] }}>
          {n}
        </motion.span>
      </AnimatePresence>
    </span>
  );
}

export function Header() {
  const categories = useCategories();
  const me = useMe();
  const cart = useCart();
  const { openDrawer } = useCartUi();
  const toast = useToast();
  const [menu, setMenu] = useState(false);
  const count = cart.data?.itemCount ?? 0;
  const links = categories.data ?? [];
  return (
    <header className="header">
      <div className="container header__row">
        <button type="button" className="icon-btn menu-btn" aria-label="Open menu" onClick={() => setMenu(true)}>
          <Icon name="menu" size={24} />
        </button>
        <Link to="/" className="wordmark" aria-label="Varno home">
          Varno
        </Link>
        <nav className="nav" aria-label="Main">
          {links.map((c) => (
            <NavLink key={c.id} to={`/c/${c.slug}`}>
              {c.name}
            </NavLink>
          ))}
        </nav>
        <div className="header__tools">
          <button type="button" className="icon-btn" aria-label="Search" onClick={() => toast.show("Search is coming soon.")}>
            <Icon name="search" size={24} />
          </button>
          <Link to={me.data ? "/account" : "/signin"} className="icon-btn" aria-label={me.data ? "Account" : "Sign in"}>
            <Icon name="user" size={24} />
          </Link>
          <button type="button" className="icon-btn" aria-label={`Cart, ${count} ${count === 1 ? "item" : "items"}`} onClick={openDrawer} data-cart-target>
            <Icon name="cart" size={24} />
            {count > 0 ? <Count n={count} /> : null}
          </button>
        </div>
      </div>
      <Drawer open={menu} onClose={() => setMenu(false)} label="Menu" side="left">
        <nav className="menu-links" aria-label="Menu">
          {links.map((c) => (
            <Link key={c.id} to={`/c/${c.slug}`} onClick={() => setMenu(false)}>
              {c.name}
            </Link>
          ))}
          <Link to={me.data ? "/account" : "/signin"} onClick={() => setMenu(false)}>
            {me.data ? "Account" : "Sign in"}
          </Link>
          <Link to="/cart" onClick={() => setMenu(false)}>
            Cart
          </Link>
        </nav>
      </Drawer>
    </header>
  );
}
