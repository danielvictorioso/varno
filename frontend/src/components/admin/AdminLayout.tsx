import { useState, type MouseEvent, type ReactNode } from "react";
import { Link, Navigate, NavLink, useLocation } from "react-router";
import { useMe } from "@/api/hooks";
import { DirtyGuardProvider, useDirtyGuard } from "@/components/admin/guard";
import { navFor } from "@/components/admin/nav";
import { AdminRoleProvider, adminRoleOf, useAdminRole } from "@/components/admin/role";
import { Icon } from "@/components/primitives/Icon";
import { Drawer } from "@/components/primitives/Overlay";
import { SweepLoader } from "@/components/primitives/SweepLoader";
import { useDocumentTitle } from "@/lib/useDocumentTitle";

function Nav({ onNavigate }: { onNavigate?: () => void }) {
  const { go } = useDirtyGuard();
  const { role } = useAdminRole();
  const click = (to: string) => (e: MouseEvent<HTMLAnchorElement>) => {
    if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    onNavigate?.();
    go(to);
  };
  return (
    <nav className="adm-nav" aria-label="Admin">
      {navFor(role).map((g) => (
        <div className="adm-nav__group" key={g.label} role="group" aria-label={g.label}>
          <p className="adm-nav__label" aria-hidden="true">
            {g.label}
          </p>
          {g.items.map((n) => (
            <NavLink key={n.to} to={n.to} end={n.end} onClick={click(n.to)} className="adm-nav__link">
              {n.label}
            </NavLink>
          ))}
        </div>
      ))}
      <Link to="/" className="adm-nav__link adm-nav__back" onClick={click("/")}>
        Back to store
      </Link>
    </nav>
  );
}

function Shell({ children }: { children: ReactNode }) {
  const [menu, setMenu] = useState(false);
  return (
    <div className="adm">
      <a className="skip-link" href="#admin-main">
        Skip to content
      </a>
      <aside className="adm-side">
        <div className="adm-side__in">
        <Link to="/admin" className="adm-brand">
          Varno <span className="adm-brand__tag">Admin</span>
        </Link>
        <Nav />
        </div>
      </aside>
      <header className="adm-bar">
        <button type="button" className="icon-btn" aria-label="Open admin menu" onClick={() => setMenu(true)}>
          <Icon name="menu" size={24} />
        </button>
        <Link to="/admin" className="adm-brand">
          Varno <span className="adm-brand__tag">Admin</span>
        </Link>
      </header>
      <Drawer open={menu} onClose={() => setMenu(false)} label="Admin menu" side="left">
        <div className="adm-sheet">
          <p className="adm-brand">
            Varno <span className="adm-brand__tag">Admin</span>
          </p>
          <Nav onNavigate={() => setMenu(false)} />
        </div>
      </Drawer>
      <main className="adm-main" id="admin-main" tabIndex={-1}>
        {children}
      </main>
    </div>
  );
}

function Forbidden() {
  useDocumentTitle("Staff only");
  return (
    <main id="main" className="adm-forbidden">
      <h1 className="adm-title">This area is for store staff</h1>
      <p className="adm-lede">Your account does not have access to the admin tools. If you think it should, ask the store owner.</p>
      <Link to="/" className="btn btn--primary">
        <span className="btn__label">Back to the shop</span>
      </Link>
    </main>
  );
}

/** Anonymous goes to sign in, signed-in non-admins see the 403 page, admins get the sidebar shell. */
export function AdminGate({ children }: { children: ReactNode }) {
  const me = useMe();
  const location = useLocation();
  if (me.isPending)
    return (
      <div className="adm-boot">
        <SweepLoader label="Loading admin" />
      </div>
    );
  if (!me.data) return <Navigate to={`/signin?next=${encodeURIComponent(location.pathname + location.search)}`} replace />;
  const role = adminRoleOf(me.data);
  if (!role) return <Forbidden />;
  return (
    <AdminRoleProvider role={role}>
      <DirtyGuardProvider>
        <Shell>{children}</Shell>
      </DirtyGuardProvider>
    </AdminRoleProvider>
  );
}
