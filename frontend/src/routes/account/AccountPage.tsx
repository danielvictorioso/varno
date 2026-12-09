import { useState, type FormEvent } from "react";
import { useMe, useOrders } from "@/api/hooks";
import { ApiError } from "@/api/errors";
import type { User } from "@/api/types";
import { Input } from "@/components/primitives/Field";
import { isStaff, useAddresses, useUpdateProfile, useWishlistCount } from "@/features/account/api";
import { FormActions, InlineError, Row, RowSkeletons, SectionHead } from "@/features/account/parts";
import { countryName, displayCase, formatDate, STATUS_LABEL } from "@/lib/format";
import { useDocumentTitle } from "@/lib/useDocumentTitle";

function NameEditor({ user, onDone }: { user: User; onDone: () => void }) {
  const update = useUpdateProfile();
  const [name, setName] = useState(user.displayName);
  const [error, setError] = useState<string | null>(null);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const next = name.trim();
    if (!next) return setError("Enter your name.");
    if (next === user.displayName) return onDone();
    setError(null);
    update.mutate({ displayName: next }, { onSuccess: onDone, onError: (err) => setError(err instanceof ApiError ? (err.fieldMessage("displayName") ?? err.detail ?? err.title) : "Couldn't save your name.") });
  };
  return (
    <form className="aform" onSubmit={submit} noValidate aria-busy={update.isPending}>
      <Input label="Name" autoComplete="name" maxLength={80} value={name} onChange={(e) => setName(e.target.value)} error={error ?? undefined} required />
      <FormActions saving={update.isPending} onCancel={onDone} />
    </form>
  );
}

/** Overview: a name row you can edit in place, then three quiet summaries and, for staff, the admin link. */
export function AccountPage() {
  useDocumentTitle("Account");
  const me = useMe();
  const user = me.data;
  const orders = useOrders(!!user);
  const addresses = useAddresses(!!user);
  const wishlist = useWishlistCount(!!user);
  const [editingName, setEditingName] = useState(false);
  if (!user) return null;
  const latest = orders.data?.pages[0]?.items[0];
  const home = addresses.data?.find((a) => a.isDefaultShipping) ?? addresses.data?.[0];
  return (
    <>
      <SectionHead title="Overview" />
      {orders.isPending || addresses.isPending ? (
        <RowSkeletons n={4} />
      ) : (
        <ul className="arows">
          <Row label="Name" open={editingName} onOpen={() => setEditingName(true)} editor={<NameEditor user={user} onDone={() => setEditingName(false)} />}>
            <span className="arow__strong">{displayCase(user.displayName)}</span>
          </Row>
          {orders.isError ? (
            <Row label="Latest order" to="/account/orders" actionLabel="Orders">
              <span className="muted">We couldn't load your orders.</span>
            </Row>
          ) : latest ? (
            <Row label="Latest order" to={`/orders/${latest.number}`} actionLabel="View">
              <span className="arow__strong tabular">{latest.number}</span>
              <span className="arow__sub">
                {STATUS_LABEL[latest.status] ?? latest.status}, {formatDate(latest.createdAt)}
              </span>
            </Row>
          ) : (
            <Row label="Latest order" to="/c/watches" actionLabel="Shop watches">
              <span className="muted">No orders yet.</span>
            </Row>
          )}
          {home ? (
            <Row label="Default address" to="/account/addresses" actionLabel="Manage">
              <span className="arow__strong">{home.fullName}</span>
              <span className="arow__sub">
                {home.line1}, {home.city}, {countryName(home.country)}
              </span>
            </Row>
          ) : (
            <Row label="Default address" to="/account/addresses" actionLabel="Add">
              <span className="muted">No saved addresses.</span>
            </Row>
          )}
          <Row label="Wishlist" to="/account/wishlist" actionLabel="View">
            {wishlist.data !== undefined ? (
              <span className="arow__strong tabular">
                {wishlist.data} {wishlist.data === 1 ? "piece" : "pieces"} saved
              </span>
            ) : (
              <span className="muted">Pieces you save for later.</span>
            )}
          </Row>
          {isStaff(user.roles) ? (
            <Row label="Store admin" to="/admin" actionLabel="Open">
              <span className="muted">Products, orders, returns and reviews.</span>
            </Row>
          ) : null}
        </ul>
      )}
      {addresses.isError && !addresses.isPending ? <InlineError>We couldn't load your addresses.</InlineError> : null}
    </>
  );
}
