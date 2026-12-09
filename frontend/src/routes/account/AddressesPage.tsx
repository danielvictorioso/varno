import { useState } from "react";
import { ApiError } from "@/api/errors";
import type { Address, AddressInput } from "@/api/types";
import { Button } from "@/components/primitives/Button";
import { AddressForm } from "@/features/account/AddressForm";
import { useAddressMutations, useAddresses } from "@/features/account/api";
import { InlineError, RowSkeletons, SectionHead } from "@/features/account/parts";
import { countryName } from "@/lib/format";
import { useDocumentTitle } from "@/lib/useDocumentTitle";

export const ADDRESS_LIMIT = 10;

function addressName(a: Address): string {
  return a.label ? `${a.label}, ${a.line1}` : `${a.fullName}, ${a.line1}`;
}

function AddressBlock({ a, busy, onEdit, onMakeDefault, onRemove }: { a: Address; busy: boolean; onEdit: () => void; onMakeDefault: () => void; onRemove: () => void }) {
  const [confirming, setConfirming] = useState(false);
  return (
    <li className="addr">
      <div className="addr__body">
        {a.isDefaultShipping || a.label ? (
          <p className="addr__tag">
            {a.label ? <span>{a.label}</span> : null}
            {a.isDefaultShipping ? <span className="addr__default">Default</span> : null}
          </p>
        ) : null}
        <p className="addr__name">{a.fullName}</p>
        <p className="addr__lines">
          {a.line1}
          {a.line2 ? <>, {a.line2}</> : null}
          <br />
          {a.city}, {a.region} {a.postalCode}
          <br />
          {countryName(a.country)}
          {a.phone ? (
            <>
              <br />
              {a.phone}
            </>
          ) : null}
        </p>
      </div>
      {confirming ? (
        <div className="addr__actions" role="group" aria-label="Confirm removal">
          <span className="addr__ask">Remove this address?</span>
          <Button variant="destructive" size="sm" onClick={onRemove} disabled={busy} data-autofocus>
            Remove
          </Button>
          <Button variant="quiet" size="sm" onClick={() => setConfirming(false)}>
            Keep
          </Button>
        </div>
      ) : (
        <div className="addr__actions">
          <Button variant="quiet" size="sm" onClick={onEdit} aria-label={`Edit ${addressName(a)}`}>
            Edit
          </Button>
          {a.isDefaultShipping ? null : (
            <Button variant="quiet" size="sm" onClick={onMakeDefault} disabled={busy} aria-label={`Make ${addressName(a)} the default address`}>
              Make default
            </Button>
          )}
          <Button variant="destructive" size="sm" onClick={() => setConfirming(true)} aria-label={`Remove ${addressName(a)}`}>
            Remove
          </Button>
        </div>
      )}
    </li>
  );
}

export function AddressesPage() {
  useDocumentTitle("Addresses");
  const q = useAddresses();
  const { create, update, remove, makeDefault } = useAddressMutations();
  const [form, setForm] = useState<"new" | Address | null>(null);
  const [error, setError] = useState<ApiError | null>(null);
  const list = q.data ?? [];
  const full = list.length >= ADDRESS_LIMIT;
  const saving = create.isPending || update.isPending;
  const close = () => {
    setForm(null);
    setError(null);
  };
  const submit = (body: AddressInput) => {
    setError(null);
    const onError = (e: Error) => setError(e instanceof ApiError ? e : new ApiError({ status: 0, code: "unknown", title: e.message }));
    if (form === "new") create.mutate(body, { onSuccess: close, onError });
    else if (form) update.mutate({ id: form.id, body }, { onSuccess: close, onError });
  };
  return (
    <>
      <SectionHead title="Addresses" lede="Saved delivery addresses. The default one is filled in at checkout." />
      {q.isPending ? (
        <RowSkeletons n={2} />
      ) : q.isError ? (
        <div className="state" role="alert">
          <p>{q.error.message}</p>
          <Button variant="secondary" onClick={() => void q.refetch()}>
            Try again
          </Button>
        </div>
      ) : (
        <>
          {list.length === 0 && form === null ? (
            <div className="state state--left">
              <h3>No saved addresses</h3>
              <p>Add one and checkout will fill it in for you.</p>
            </div>
          ) : (
            <ul className="addrs">
              {list.map((a) => (
                <AddressBlock
                  key={a.id}
                  a={a}
                  busy={makeDefault.isPending || remove.isPending}
                  onEdit={() => {
                    setError(null);
                    setForm(a);
                  }}
                  onMakeDefault={() => makeDefault.mutate(a)}
                  onRemove={() => remove.mutate(a.id)}
                />
              ))}
            </ul>
          )}
          {form !== null ? (
            <div className="addr-form">
              <h3 className="addr-form__title">{form === "new" ? "Add address" : "Edit address"}</h3>
              <AddressForm key={form === "new" ? "new" : form.id} address={form === "new" ? undefined : form} isFirst={list.length === 0} saving={saving} error={error} onSubmit={submit} onCancel={close} />
            </div>
          ) : full ? (
            <p className="muted addr__limit">You've saved the most we can keep ({ADDRESS_LIMIT}). Remove one to add another.</p>
          ) : (
            <Button variant={list.length === 0 ? "primary" : "secondary"} onClick={() => setForm("new")}>
              Add address
            </Button>
          )}
          {remove.isError ? <InlineError>Couldn't remove that address. Try again.</InlineError> : null}
        </>
      )}
    </>
  );
}
