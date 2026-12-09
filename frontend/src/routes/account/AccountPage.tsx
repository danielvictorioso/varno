import { Link, Navigate } from "react-router";
import { useAuthActions, useMe } from "@/api/hooks";
import { Button } from "@/components/primitives/Button";
import { Skeleton } from "@/components/primitives/Skeleton";
import { displayCase, firstName } from "@/lib/format";
import { useDocumentTitle } from "@/lib/useDocumentTitle";

export function AccountPage() {
  useDocumentTitle("Account");
  const me = useMe();
  const { logout } = useAuthActions();
  if (me.isPending)
    return (
      <div className="container page page--narrow">
        <Skeleton width="50%" height={44} />
      </div>
    );
  if (!me.data) return <Navigate to="/signin?next=/account" replace />;
  return (
    <div className="container page page--narrow">
      <h1 className="account__title">Hello, {firstName(me.data.displayName)}</h1>
      <p className="account__id">
        <span className="account__name">{displayCase(me.data.displayName)}</span>
        <span className="account__email">{me.data.email}</span>
      </p>
      <div className="actions">
        <Link to="/account/orders" className="btn btn--primary">
          <span className="btn__label">View orders</span>
        </Link>
        {me.data.roles.includes("admin") ? (
          <Link to="/admin" className="btn btn--secondary">
            <span className="btn__label">Admin</span>
          </Link>
        ) : null}
        <Button variant="secondary" loading={logout.isPending} onClick={() => logout.mutate()}>
          Sign out
        </Button>
      </div>
    </div>
  );
}
