import { AnimatePresence, motion } from "motion/react";
import { useEffect, useState } from "react";
import { Link, NavLink } from "react-router";
import { useCategories, useMe } from "@/api/hooks";
import { Icon } from "@/components/primitives/Icon";
import { Drawer } from "@/components/primitives/Overlay";
import { SearchPanel } from "@/components/shell/SearchPanel";
import { useCartUi } from "@/features/cart/CartUi";
import { AccountMenu } from "@/features/account/AccountMenu";
import { isStaff } from "@/features/account/api";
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
  const [menu, setMenu] = useState(false);
  const [search, setSearch] = useState(false);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "/" || e.metaKey || e.ctrlKey || e.altKey) return;
      const el = e.target as HTMLElement | null;
      if (el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName))) return;
      // Never stack a second focus trap on an open dialog, drawer or sheet.
      if (document.querySelector('[role="dialog"][aria-modal="true"]')) return;
      e.preventDefault();
      setSearch(true);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);
  const staff = isStaff(me.data?.roles);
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
          <NavLink to="/collections">Collections</NavLink>
        </nav>
        <div className="header__tools">
          <button type="button" className="icon-btn" aria-label="Search" aria-haspopup="dialog" aria-keyshortcuts="/" onClick={() => setSearch(true)}>
            <Icon name="search" size={24} />
          </button>
          {me.data ? (
            <AccountMenu user={me.data} />
          ) : (
            <Link to="/signin" className="icon-btn" aria-label="Sign in">
              <Icon name="user" size={24} />
            </Link>
          )}
          <button type="button" className="icon-btn" aria-label={`Cart, ${count} ${count === 1 ? "item" : "items"}`} onClick={openDrawer} data-cart-target>
            <Icon name="cart" size={24} />
            {count > 0 ? <Count n={count} /> : null}
          </button>
        </div>
      </div>
      <SearchPanel open={search} onClose={() => setSearch(false)} />
      <Drawer open={menu} onClose={() => setMenu(false)} label="Menu" side="left">
        <nav className="menu-links" aria-label="Menu">
          {links.map((c) => (
            <Link key={c.id} to={`/c/${c.slug}`} onClick={() => setMenu(false)}>
              {c.name}
            </Link>
          ))}
          <Link to="/collections" onClick={() => setMenu(false)}>
            Collections
          </Link>
          <Link to={me.data ? "/account" : "/signin"} onClick={() => setMenu(false)}>
            {me.data ? "Account" : "Sign in"}
          </Link>
          {me.data ? (
            <>
              <Link to="/account/orders" onClick={() => setMenu(false)}>
                Orders
              </Link>
              <Link to="/account/wishlist" onClick={() => setMenu(false)}>
                Wishlist
              </Link>
            </>
          ) : null}
          {staff ? (
            <Link to="/admin" onClick={() => setMenu(false)}>
              Store admin
            </Link>
          ) : null}
          <Link to="/cart" onClick={() => setMenu(false)}>
            Cart
          </Link>
        </nav>
      </Drawer>
    </header>
  );
}
