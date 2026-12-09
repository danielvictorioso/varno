import { AnimatePresence, motion } from "motion/react";
import { useEffect, useRef, type ReactNode } from "react";
import { Link } from "react-router";
import { Icon } from "@/components/primitives/Icon";
import { Button } from "@/components/primitives/Button";
import { Skeleton } from "@/components/primitives/Skeleton";

type RowProps = {
  label: string;
  /** What the row shows while closed. */
  children: ReactNode;
  actionLabel?: string;
  /** The inline editor; rendered under the row while `open`. */
  editor?: ReactNode;
  open?: boolean;
  onOpen?: () => void;
  /** A quiet link action instead of an editor. */
  to?: string;
  /** Extra content under the value, always visible (for example a pending-change notice). */
  note?: ReactNode;
};

/** A hairline-ruled row: label, value, quiet action. Editing expands inline under the row, never in a modal. */
export function Row({ label, children, actionLabel = "Edit", editor, open = false, onOpen, to, note }: RowProps) {
  const line = useRef<HTMLDivElement>(null);
  const editorRef = useRef<HTMLDivElement>(null);
  const was = useRef(open);
  useEffect(() => {
    if (open && !was.current) editorRef.current?.querySelector<HTMLElement>("input, select, textarea")?.focus({ preventScroll: true });
    if (!open && was.current) line.current?.querySelector<HTMLElement>(".arow__action")?.focus({ preventScroll: true });
    was.current = open;
  }, [open]);
  return (
    <li className="arow">
      <div className="arow__line" ref={line}>
        <span className="arow__label">{label}</span>
        <div className="arow__value">
          {children}
          {note}
        </div>
        {to ? (
          <Link to={to} className="btn btn--quiet btn--sm arow__action">
            <span className="btn__label">{actionLabel}</span>
          </Link>
        ) : onOpen ? (
          <Button variant="quiet" size="sm" className={`arow__action${open ? " arow__action--hidden" : ""}`} aria-expanded={open} onClick={onOpen} tabIndex={open ? -1 : 0}>
            {actionLabel}
          </Button>
        ) : (
          <span />
        )}
      </div>
      <AnimatePresence initial={false}>
        {open && editor ? (
          <motion.div
            key="editor"
            ref={editorRef}
            className="arow__editor"
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.18, ease: [0.2, 0.8, 0.2, 1] }}
          >
            <div className="arow__editor-inner">{editor}</div>
          </motion.div>
        ) : null}
      </AnimatePresence>
    </li>
  );
}

export function RowSkeletons({ n = 3 }: { n?: number }) {
  return (
    <ul className="arows" aria-hidden="true">
      {Array.from({ length: n }, (_, i) => (
        <li key={i} className="arow">
          <div className="arow__line">
            <Skeleton width="100%" height={44} />
          </div>
        </li>
      ))}
    </ul>
  );
}

export function FormActions({ saving, saveLabel = "Save", onCancel, disabled }: { saving?: boolean; saveLabel?: string; onCancel: () => void; disabled?: boolean }) {
  return (
    <div className="aform__actions">
      <Button variant="primary" type="submit" loading={saving} disabled={disabled}>
        {saveLabel}
      </Button>
      <Button variant="quiet" onClick={onCancel} disabled={saving}>
        Cancel
      </Button>
    </div>
  );
}

/** Section heading; below 1280 it also carries the back link to the section list. */
export function SectionHead({ title, lede, back = { to: "/account", label: "Account" } }: { title: string; lede?: string; back?: { to: string; label: string } }) {
  return (
    <div className="asection__head">
      <Link to={back.to} className="account__back">
        <Icon name="left" size={20} />
        <span>{back.label}</span>
      </Link>
      <h2 className="asection__title">{title}</h2>
      {lede ? <p className="asection__lede">{lede}</p> : null}
    </div>
  );
}

export function InlineError({ children }: { children: ReactNode }) {
  return (
    <p className="banner banner--error" role="alert">
      {children}
    </p>
  );
}
