import { Icon } from "@/components/primitives/Icon";
import { formatDateTime } from "@/lib/format";

export type StepState = "done" | "current" | "future";
export type Step = {
  key: string;
  label: string;
  /** Location, note or expectation under the label. */
  detail?: string | null;
  time?: string | null;
  state: StepState;
  /** An exception: label and icon in the warning colour. */
  exception?: boolean;
};

const STATE_TEXT: Record<StepState, string> = { done: "Done", current: "Current step", future: "Upcoming" };

/**
 * Vertical checkpoints on a 1px rule: done steps filled ink, the current step a ring with the signal sweep
 * (static arc under reduced motion), future steps hollow and faint.
 */
export function Timeline({ steps, label }: { steps: Step[]; label: string }) {
  return (
    <ol className="trk" aria-label={label}>
      {steps.map((s) => (
        <li key={s.key} className={`trk__step trk__step--${s.state}${s.exception ? " trk__step--exception" : ""}`} aria-current={s.state === "current" ? "step" : undefined}>
          <span className="trk__mark" aria-hidden="true">
            {s.state === "current" ? (
              <svg className="trk__sweep" width="12" height="12" viewBox="0 0 12 12" focusable="false">
                <circle cx="6" cy="6" r="5" fill="var(--surface)" stroke="var(--rule-strong)" strokeWidth="1" />
                <circle className="trk__arc" cx="6" cy="6" r="5" fill="none" stroke="var(--signal)" strokeWidth="2" strokeLinecap="round" strokeDasharray="8 32" />
              </svg>
            ) : (
              <span className="trk__dot" />
            )}
          </span>
          <span className="trk__body">
            <span className="trk__label">
              {s.exception ? <Icon name="alert" size={16} /> : null}
              {s.label}
              <span className="trk__sr"> ({STATE_TEXT[s.state]})</span>
            </span>
            {s.detail ? <span className="trk__detail">{s.detail}</span> : null}
            {s.time ? <time className="trk__time tabular" dateTime={s.time}>{formatDateTime(s.time)}</time> : null}
          </span>
        </li>
      ))}
    </ol>
  );
}
