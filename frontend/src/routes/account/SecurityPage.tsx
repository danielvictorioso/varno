import { useState, type FormEvent } from "react";
import { useMe } from "@/api/hooks";
import { ApiError } from "@/api/errors";
import { Button } from "@/components/primitives/Button";
import { Input } from "@/components/primitives/Field";
import { DeleteDialog } from "@/features/account/DeleteDialog";
import { passwordError, useProfile, useSecurityActions } from "@/features/account/api";
import { FormActions, InlineError, Row, RowSkeletons, SectionHead } from "@/features/account/parts";
import { useDocumentTitle } from "@/lib/useDocumentTitle";

const PASSWORD_HINT = "12 or more characters, mixing at least two of letters, numbers or symbols.";

/** Anything the field itself can't show: rate limits, lockouts, network errors. */
function general(e: unknown): string | undefined {
  if (!(e instanceof ApiError)) return undefined;
  if (e.code === "rate_limited") return "Too many attempts. Wait a few minutes and try again.";
  if (e.code === "account_locked") return "This account is temporarily locked after too many attempts. Try again later.";
  if (e.code === "reauth_failed" || e.code === "email_taken" || e.errors.length > 0) return undefined;
  return e.detail ?? e.title;
}

function EmailEditor({ initial, onDone }: { initial: string; onDone: () => void }) {
  const { changeEmail } = useSecurityActions();
  const [newEmail, setNewEmail] = useState(initial);
  const [password, setPassword] = useState("");
  const [empty, setEmpty] = useState<{ email?: string; password?: string }>({});
  const err = changeEmail.error;
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (changeEmail.isPending) return;
    const next: typeof empty = {};
    if (!newEmail.trim()) next.email = "Enter your new email address.";
    if (!password) next.password = "Enter your current password.";
    setEmpty(next);
    if (next.email || next.password) return;
    changeEmail.mutate({ newEmail: newEmail.trim(), currentPassword: password }, { onSuccess: onDone });
  };
  const emailMsg = empty.email ?? (err instanceof ApiError && err.code === "email_taken" ? "That email is already in use." : err instanceof ApiError ? err.fieldMessage("newEmail") : undefined);
  return (
    <form className="aform" onSubmit={submit} noValidate aria-busy={changeEmail.isPending}>
      {general(err) ? <InlineError>{general(err)}</InlineError> : null}
      <Input label="New email" type="email" autoComplete="email" value={newEmail} onChange={(e) => setNewEmail(e.target.value)} error={emailMsg} />
      <Input label="Current password" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} error={empty.password ?? passwordError(err)} />
      <FormActions saving={changeEmail.isPending} saveLabel="Send confirmation" onCancel={onDone} />
    </form>
  );
}

function PasswordEditor({ onDone }: { onDone: () => void }) {
  const { changePassword } = useSecurityActions();
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [empty, setEmpty] = useState<{ current?: string; next?: string }>({});
  const err = changePassword.error;
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (changePassword.isPending) return;
    const m: typeof empty = {};
    if (!current) m.current = "Enter your current password.";
    if (!next) m.next = "Enter a new password.";
    setEmpty(m);
    if (m.current || m.next) return;
    changePassword.mutate({ currentPassword: current, newPassword: next }, { onSuccess: onDone });
  };
  return (
    <form className="aform" onSubmit={submit} noValidate aria-busy={changePassword.isPending}>
      {general(err) ? <InlineError>{general(err)}</InlineError> : null}
      <Input label="Current password" type="password" autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} error={empty.current ?? passwordError(err)} />
      <Input
        label="New password"
        type="password"
        autoComplete="new-password"
        value={next}
        onChange={(e) => setNext(e.target.value)}
        hint={PASSWORD_HINT}
        error={empty.next ?? (err instanceof ApiError ? err.fieldMessage("newPassword") : undefined)}
      />
      <FormActions saving={changePassword.isPending} saveLabel="Change password" onCancel={onDone} />
    </form>
  );
}

function RevokeEditor({ onDone }: { onDone: () => void }) {
  const { revokeSessions } = useSecurityActions();
  const [password, setPassword] = useState("");
  const [empty, setEmpty] = useState<string | undefined>();
  const err = revokeSessions.error;
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (revokeSessions.isPending) return;
    if (!password) return setEmpty("Enter your current password.");
    setEmpty(undefined);
    revokeSessions.mutate({ currentPassword: password });
  };
  return (
    <form className="aform" onSubmit={submit} noValidate aria-busy={revokeSessions.isPending}>
      <p className="aform__note">This signs you out on every device, including this one.</p>
      {general(err) ? <InlineError>{general(err)}</InlineError> : null}
      <Input label="Current password" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} error={empty ?? passwordError(err)} />
      <FormActions saving={revokeSessions.isPending} saveLabel="Sign out everywhere" onCancel={onDone} />
    </form>
  );
}

type Open = "email" | "password" | "revoke" | null;

export function SecurityPage() {
  useDocumentTitle("Security");
  const me = useMe();
  const profile = useProfile();
  const { deleteAccount } = useSecurityActions();
  const [open, setOpen] = useState<Open>(null);
  const [deleting, setDeleting] = useState(false);
  const close = () => setOpen(null);
  const email = profile.data?.email ?? me.data?.email ?? "";
  const pending = profile.data?.pendingEmail ?? null;
  const delErr = deleteAccount.error;
  return (
    <>
      <SectionHead title="Security" lede="Changing any of these asks for your current password." />
      {profile.isPending ? (
        <RowSkeletons n={3} />
      ) : profile.isError ? (
        <div className="state" role="alert">
          <p>{profile.error.message}</p>
          <Button variant="secondary" onClick={() => void profile.refetch()}>
            Try again
          </Button>
        </div>
      ) : (
        <ul className="arows">
          <Row
            label="Email"
            open={open === "email"}
            onOpen={() => setOpen("email")}
            actionLabel={pending ? "Resend" : "Change"}
            editor={<EmailEditor key={pending ?? "none"} initial={pending ?? ""} onDone={close} />}
            note={
              pending ? (
                <span className="arow__notice" role="status">
                  Check {pending} for a confirmation link. Your email stays the same until you confirm.
                </span>
              ) : null
            }
          >
            <span className="arow__strong arow__break">{email}</span>
          </Row>
          <Row label="Password" open={open === "password"} onOpen={() => setOpen("password")} actionLabel="Change" editor={<PasswordEditor onDone={close} />}>
            <span className="muted">Use a long password you don't use anywhere else.</span>
          </Row>
          <Row label="Sign out everywhere" open={open === "revoke"} onOpen={() => setOpen("revoke")} actionLabel="Sign out" editor={<RevokeEditor onDone={close} />}>
            <span className="muted">Ends your session on every browser and device, including this one.</span>
          </Row>
        </ul>
      )}
      <div className="adanger">
        <h3 className="adanger__title">Delete account</h3>
        <p className="adanger__text">Permanently remove your account, saved addresses and wishlist.</p>
        <Button variant="destructive" onClick={() => setDeleting(true)}>
          Delete account
        </Button>
      </div>
      <DeleteDialog
        open={deleting}
        onClose={() => {
          setDeleting(false);
          deleteAccount.reset();
        }}
        onConfirm={(currentPassword) => deleteAccount.mutate({ currentPassword })}
        pending={deleteAccount.isPending}
        passwordError={passwordError(delErr)}
        generalError={general(delErr)}
      />
    </>
  );
}
