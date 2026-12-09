import type { ReactNode } from "react";
import { Button } from "@/components/primitives/Button";

/** The sticky save strip every admin form ends with. Submit goes through the surrounding `<form>`. */
export function SaveBar({
  dirty,
  busy,
  saved = "All changes saved",
  unsaved = "Unsaved changes",
  submitLabel = "Save changes",
  onDiscard,
  extra,
  alwaysEnabled,
}: {
  dirty: boolean;
  busy: boolean;
  saved?: string;
  unsaved?: string;
  submitLabel?: string;
  onDiscard?: () => void;
  extra?: ReactNode;
  alwaysEnabled?: boolean;
}) {
  return (
    <div className="adm-savebar" role="region" aria-label="Save changes">
      <p className={`adm-savebar__state${dirty ? " adm-savebar__state--dirty" : ""}`} role="status">
        <span className="adm-savebar__dot" aria-hidden="true" />
        {dirty ? unsaved : saved}
      </p>
      <div className="adm-savebar__actions">
        {extra}
        {dirty && onDiscard ? (
          <Button variant="quiet" disabled={busy} onClick={onDiscard}>
            Discard
          </Button>
        ) : null}
        <Button type="submit" variant="primary" loading={busy} disabled={!alwaysEnabled && !dirty}>
          {submitLabel}
        </Button>
      </div>
    </div>
  );
}
