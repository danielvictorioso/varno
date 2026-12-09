import { Link, Navigate } from "react-router";
import { useAuthActions, useMe } from "@/api/hooks";
import { Button } from "@/components/primitives/Button";
import { Skeleton } from "@/components/primitives/Skeleton";
import { truncateWords } from "@/lib/format";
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
      <h1 className="page__title" title={me.data.displayName}>
        Hello, {truncateWords(me.data.displayName)}
      </h1>
      <dl className="specs">
        <div className="specs__row">
          <dt>Email</dt>
          <dd>{me.data.email}</dd>
        </div>
      </dl>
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
