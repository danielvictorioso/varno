import { useState, type FormEvent } from "react";
import { Button } from "@/components/primitives/Button";
import { Input } from "@/components/primitives/Field";
import { Dialog } from "@/components/primitives/Overlay";

type Props = {
  open: boolean;
  onClose: () => void;
  onConfirm: (currentPassword: string) => void;
  pending: boolean;
  /** Message for the password field, for example a wrong password. */
  passwordError?: string;
  /** Anything that is not about the password. */
  generalError?: string;
};

export const DELETE_WORD = "DELETE";

export function isDeleteReady(password: string, typed: string): boolean {
  return password.length > 0 && typed === DELETE_WORD;
}

function Body({ onClose, onConfirm, pending, passwordError, generalError }: Omit<Props, "open">) {
  const [password, setPassword] = useState("");
  const [typed, setTyped] = useState("");
  const ready = isDeleteReady(password, typed);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (ready && !pending) onConfirm(password);
  };
  return (
    <form className="aform adelete" onSubmit={submit} noValidate>
      <h2 className="adelete__title">Delete your account</h2>
      <p className="adelete__text">
        This signs you out everywhere and removes your saved addresses, wishlist and preferences. Your past orders are kept for our records, without your name on them. This can't be undone.
      </p>
      {generalError ? (
        <p className="banner banner--error" role="alert">
          {generalError}
        </p>
      ) : null}
      <Input label="Current password" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} error={passwordError} data-autofocus />
      <Input label={`Type ${DELETE_WORD} to confirm`} autoComplete="off" autoCapitalize="characters" spellCheck={false} value={typed} onChange={(e) => setTyped(e.target.value)} />
      <div className="aform__actions">
        <Button variant="destructive" type="submit" className="btn--outlined-danger" disabled={!ready} loading={pending}>
          Delete account
        </Button>
        <Button variant="quiet" onClick={onClose} disabled={pending}>
          Cancel
        </Button>
      </div>
    </form>
  );
}

/** Needs the current password and the word DELETE; the confirm button stays disabled until both are filled. */
export function DeleteDialog({ open, ...rest }: Props) {
  return (
    <Dialog open={open} onClose={rest.onClose} label="Delete account">
      <Body {...rest} />
    </Dialog>
  );
}
