import { useId } from "react";
import type { Preferences } from "@/api/types";
import { Button } from "@/components/primitives/Button";
import { useProfile, useTogglePreference } from "@/features/account/api";
import { RowSkeletons, SectionHead } from "@/features/account/parts";
import { useDocumentTitle } from "@/lib/useDocumentTitle";

const ITEMS: { key: keyof Preferences; label: string; hint: string }[] = [
  { key: "newsletter", label: "Newsletter", hint: "Occasional notes from the workshop and new collections." },
  { key: "newArrivals", label: "New arrivals", hint: "A short email when a new watch or strap goes on sale." },
  { key: "reviewReminders", label: "Review reminders", hint: "One reminder after delivery to review what you bought." },
];

function Switch({ label, hint, on, onChange }: { label: string; hint: string; on: boolean; onChange: (next: boolean) => void }) {
  const id = useId();
  return (
    <li className="arow arow--switch">
      <div className="arow__line">
        <div className="arow__value">
          <span className="arow__strong" id={`${id}-l`}>
            {label}
          </span>
          <span className="arow__sub" id={`${id}-h`}>
            {hint}
          </span>
        </div>
        <button type="button" role="switch" aria-checked={on} aria-labelledby={`${id}-l`} aria-describedby={`${id}-h`} className="switch" onClick={() => onChange(!on)}>
          <span className="switch__thumb" />
        </button>
      </div>
    </li>
  );
}

export function PreferencesPage() {
  useDocumentTitle("Preferences");
  const q = useProfile();
  const toggle = useTogglePreference();
  return (
    <>
      <SectionHead title="Preferences" lede="Choose which emails you'd like. Order and account emails, such as receipts and security notices, are always sent." />
      {q.isPending ? (
        <RowSkeletons n={3} />
      ) : q.isError ? (
        <div className="state" role="alert">
          <p>{q.error.message}</p>
          <Button variant="secondary" onClick={() => void q.refetch()}>
            Try again
          </Button>
        </div>
      ) : (
        <ul className="arows">
          {ITEMS.map((i) => (
            <Switch key={i.key} label={i.label} hint={i.hint} on={q.data.preferences[i.key]} onChange={(next) => toggle.mutate({ [i.key]: next })} />
          ))}
        </ul>
      )}
    </>
  );
}
