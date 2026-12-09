import { useState, type ReactNode } from "react";
import { NavLink, Navigate, Outlet, useLocation } from "react-router";
import { useAuthActions, useMe } from "@/api/hooks";
import { Button } from "@/components/primitives/Button";
import { Icon } from "@/components/primitives/Icon";
import { Skeleton } from "@/components/primitives/Skeleton";
import { displayCase, firstName } from "@/lib/format";
import "@/styles/account.css";

export const SECTIONS = [
  { to: "/account", label: "Overview", end: true },
  { to: "/account/orders", label: "Orders", end: false },
  { to: "/account/returns", label: "Returns", end: false },
  { to: "/account/wishlist", label: "Wishlist", end: false },
  { to: "/account/addresses", label: "Addresses", end: false },
  { to: "/account/preferences", label: "Preferences", end: false },
  { to: "/account/security", label: "Security", end: false },
] as const;

/** At 1280 a 220px section nav sits beside the content; at 360 the nav is the index page and each section is its own route. */
export function AccountLayout({ children }: { children?: ReactNode } = {}) {
  const me = useMe();
  const { logout } = useAuthActions();
  const { pathname } = useLocation();
  // Signing out from inside the account area lands on home; a visitor who was never signed in is sent to sign in.
  const [wasSignedIn, setWasSignedIn] = useState(false);
  if (me.data && !wasSignedIn) setWasSignedIn(true);
  const isIndex = pathname.replace(/\/$/, "") === "/account";
  if (me.isPending)
    return (
      <div className="container page account">
        <Skeleton width="50%" height={44} />
      </div>
    );
  if (!me.data) return <Navigate to={wasSignedIn ? "/" : `/signin?next=${encodeURIComponent(pathname)}`} replace />;
  return (
    <div className={`container page account${isIndex ? " account--index" : ""}`}>
      <header className="account__head">
        <div className="account__who">
          <h1 className="account__title">Hello, {firstName(me.data.displayName)}</h1>
          <p className="account__id">
            <span className="account__name">{displayCase(me.data.displayName)}</span>
            <span className="account__email">{me.data.email}</span>
          </p>
        </div>
        <Button variant="quiet" className="account__signout" loading={logout.isPending} onClick={() => logout.mutate()}>
          Sign out
        </Button>
      </header>
      <div className="account__body">
        <nav className="account__nav" aria-label="Account sections">
          <ul>
            {SECTIONS.map((s) => (
              <li key={s.to}>
                <NavLink to={s.to} end={s.end} className="account__link">
                  <span>{s.label}</span>
                  <Icon name="right" size={20} className="account__chev" />
                </NavLink>
              </li>
            ))}
          </ul>
        </nav>
        <section className="account__content">
          {children ?? <Outlet />}
        </section>
      </div>
    </div>
  );
}
