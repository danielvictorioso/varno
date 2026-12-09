import { useId, useState, type ReactNode } from "react";
import { isApiError } from "@/api/errors";
import { Button } from "@/components/primitives/Button";
import { Dialog } from "@/components/primitives/Overlay";
import { Skeleton } from "@/components/primitives/Skeleton";
import { STATUS_LABEL, titleCase } from "@/lib/format";

type Tone = "ok" | "warn" | "info" | "danger" | "muted";

const TONES: Record<string, Tone> = {
  pending_payment: "warn",
  paid: "info",
  fulfilled: "info",
  shipped: "info",
  delivered: "ok",
  cancelled: "danger",
  expired: "muted",
  active: "ok",
  draft: "warn",
  archived: "muted",
  published: "ok",
  hidden: "muted",
  requested: "warn",
  approved: "info",
  received: "info",
  rejected: "danger",
  refunded: "ok",
  succeeded: "ok",
  failed: "danger",
  pending: "warn",
};

export function StatusTag({ status }: { status: string }) {
  const tone = TONES[status] ?? "muted";
  return (
    <span className={`adm-tag adm-tag--${tone}`}>
      <span className="adm-tag__dot" aria-hidden="true" />
      {STATUS_LABEL[status] ?? titleCase(status)}
    </span>
  );
}

export function PageHead({ title, children, lede }: { title: string; lede?: string; children?: ReactNode }) {
  return (
    <header className="adm-head">
      <div className="adm-head__text">
        <h1 className="adm-title">{title}</h1>
        {lede ? <p className="adm-lede">{lede}</p> : null}
      </div>
      {children ? <div className="adm-head__actions">{children}</div> : null}
    </header>
  );
}

export function RowSkeleton({ rows = 6, cols = 4 }: { rows?: number; cols?: number }) {
  return (
    <div className="adm-skel" role="status" aria-label="Loading">
      {Array.from({ length: rows }, (_, i) => (
        <div className="adm-skel__row" key={i} style={{ gridTemplateColumns: `repeat(${cols}, 1fr)` }}>
          {Array.from({ length: cols }, (_, j) => (
            <Skeleton key={j} height={16} width={j === 0 ? "80%" : "60%"} />
          ))}
        </div>
      ))}
    </div>
  );
}

export function EmptyState({ title, body, action }: { title: string; body?: string; action?: ReactNode }) {
  return (
    <div className="adm-empty">
      <p className="adm-empty__title">{title}</p>
      {body ? <p className="adm-empty__body">{body}</p> : null}
      {action ? <div className="adm-empty__action">{action}</div> : null}
    </div>
  );
}

export function ErrorState({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  const api = isApiError(error) ? error : null;
  return (
    <div className="adm-empty adm-empty--error" role="alert">
      <p className="adm-empty__title">{api?.title ?? "Something went wrong"}</p>
      <p className="adm-empty__body">{api?.detail ?? "Try again in a moment."}</p>
      {onRetry ? (
        <div className="adm-empty__action">
          <Button variant="secondary" size="sm" onClick={onRetry}>
            Retry
          </Button>
        </div>
      ) : null}
    </div>
  );
}

export function ShowMore({ shown, hasMore, loading, onMore }: { shown: number; hasMore: boolean; loading: boolean; onMore: () => void }) {
  if (shown === 0) return null;
  return (
    <div className="adm-more">
      <p className="adm-more__count tabular">{hasMore ? `Showing ${shown}` : `All ${shown} shown`}</p>
      {hasMore ? (
        <Button variant="secondary" size="sm" loading={loading} onClick={onMore}>
          Show more
        </Button>
      ) : null}
    </div>
  );
}

export function FilterTabs<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: { value: T; label: string }[];
  onChange: (v: T) => void;
}) {
  return (
    <div className="adm-tabs" role="group" aria-label={label}>
      {options.map((o) => (
        <button key={o.value} type="button" className="adm-tab" aria-pressed={value === o.value} onClick={() => onChange(o.value)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function ConfirmDialog({
  open,
  title,
  body,
  confirmLabel,
  cancelLabel = "Cancel",
  destructive,
  noteLabel,
  busy,
  onConfirm,
  onClose,
}: {
  open: boolean;
  title: string;
  body: ReactNode;
  confirmLabel: string;
  cancelLabel?: string;
  destructive?: boolean;
  noteLabel?: string;
  busy?: boolean;
  onConfirm: (note: string) => void;
  onClose: () => void;
}) {
  return (
    <Dialog open={open} onClose={onClose} label={title}>
      <ConfirmBody
        title={title}
        body={body}
        confirmLabel={confirmLabel}
        cancelLabel={cancelLabel}
        destructive={destructive}
        noteLabel={noteLabel}
        busy={busy}
        onConfirm={onConfirm}
        onClose={onClose}
      />
    </Dialog>
  );
}

/** Mounted only while the dialog is open, so the note field starts empty every time. */
function ConfirmBody({
  title,
  body,
  confirmLabel,
  cancelLabel,
  destructive,
  noteLabel,
  busy,
  onConfirm,
  onClose,
}: Omit<Parameters<typeof ConfirmDialog>[0], "open">) {
  const [note, setNote] = useState("");
  const id = useId();
  return (
    <div className="adm-dialog">
      <h2 className="adm-dialog__title">{title}</h2>
      <div className="adm-dialog__body">{body}</div>
      {noteLabel ? (
        <div className="field">
          <label className="field__label" htmlFor={`${id}-note`}>
            {noteLabel}
          </label>
          <textarea id={`${id}-note`} className="input adm-textarea" rows={3} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} />
        </div>
      ) : null}
      <div className="adm-dialog__actions">
        <Button variant="secondary" onClick={onClose} data-autofocus>
          {cancelLabel}
        </Button>
        <Button variant={destructive ? "destructive" : "primary"} className={destructive ? "btn--danger-solid" : ""} loading={busy} onClick={() => onConfirm(note.trim())}>
          {confirmLabel}
        </Button>
      </div>
    </div>
  );
}

/** Props that make a horizontally scrolling container reachable and named for keyboard and screen reader users. */
export function scrollRegion(label: string) {
  return { tabIndex: 0, role: "region", "aria-label": label } as const;
}
