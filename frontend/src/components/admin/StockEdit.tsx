import { useState, type FormEvent } from "react";
import { isApiError } from "@/api/errors";
import { useUpdateStock } from "@/api/admin";
import { Button } from "@/components/primitives/Button";
import { Icon } from "@/components/primitives/Icon";
import { useToast } from "@/components/primitives/Toast";

function focusOnMount(node: HTMLInputElement | null) {
  node?.focus();
  node?.select();
}

/** Inline "set stock on hand" control for one variant. The server refuses counts below what is reserved. */
export function StockEdit({ variantId, current, label }: { variantId: string; current: number; label: string }) {
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState(String(current));
  const [error, setError] = useState<string | null>(null);
  const update = useUpdateStock();
  const toast = useToast();

  const open = () => {
    setValue(String(current));
    setError(null);
    setEditing(true);
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const n = Number(value);
    if (value.trim() === "" || !Number.isInteger(n) || n < 0) {
      setError("Enter a whole number, zero or more.");
      return;
    }
    setError(null);
    update.mutate(
      { variantId, stockOnHand: n },
      {
        onSuccess: () => {
          setEditing(false);
          toast.show("Stock updated.", "success");
        },
        onError: (err) => {
          setError(isApiError(err) ? (err.fieldMessage("stockOnHand") ?? err.detail ?? err.title) : "Could not update stock.");
        },
      },
    );
  };

  if (!editing) {
    return (
      <Button variant="secondary" size="sm" aria-label={`Edit stock for ${label}`} onClick={open}>
        Edit stock
      </Button>
    );
  }
  return (
    <form className="adm-stock" onSubmit={submit} noValidate>
      <div className="adm-stock__row">
        <input
          className="input adm-stock__input tabular"
          type="number"
          inputMode="numeric"
          min={0}
          step={1}
          value={value}
          aria-label={`Stock on hand for ${label}`}
          aria-invalid={error ? true : undefined}
          onChange={(e) => setValue(e.target.value)}
          ref={focusOnMount}
        />
        <Button type="submit" variant="primary" size="sm" loading={update.isPending}>
          Save
        </Button>
        <Button variant="quiet" size="sm" onClick={() => setEditing(false)} disabled={update.isPending}>
          Cancel
        </Button>
      </div>
      {error ? (
        <p className="field__error" role="alert">
          <Icon name="alert" size={16} />
          <span>{error}</span>
        </p>
      ) : null}
    </form>
  );
}
