import { useEffect, useRef, useState } from "react";
import type { Shipment } from "@/api/types";
import { Icon } from "@/components/primitives/Icon";
import { CARRIER_NAME } from "@/features/care/steps";

const safeUrl = (u: string): string | null => {
  try {
    const url = new URL(u);
    return url.protocol === "https:" || url.protocol === "http:" ? url.href : null;
  } catch {
    return null;
  }
};

/** Carrier, tracking number with a copy button, and an outbound quiet link. The number wraps rather than overflowing. */
export function TrackingPanel({ shipment }: { shipment: Shipment }) {
  const [copied, setCopied] = useState<"idle" | "ok" | "fail">("idle");
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  const carrier = CARRIER_NAME[shipment.carrier];
  const href = safeUrl(shipment.trackingUrl);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(shipment.trackingNumber);
      setCopied("ok");
    } catch {
      setCopied("fail");
    }
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setCopied("idle"), 2000);
  };
  return (
    <div className="trkinfo">
      <dl className="trkinfo__list">
        <div>
          <dt>Carrier</dt>
          <dd>{carrier}</dd>
        </div>
        <div>
          <dt>Tracking number</dt>
          <dd className="trkinfo__num tabular">{shipment.trackingNumber}</dd>
        </div>
      </dl>
      <div className="trkinfo__actions">
        <button type="button" className="btn btn--quiet btn--sm trkinfo__copy" onClick={() => void copy()} aria-label="Copy tracking number">
          <Icon name={copied === "ok" ? "check" : "copy"} size={20} />
          <span className="btn__label">{copied === "ok" ? "Copied" : copied === "fail" ? "Copy failed" : "Copy"}</span>
        </button>
        {href ? (
          <a className="btn btn--quiet btn--sm" href={href} target="_blank" rel="noopener noreferrer">
            <span className="btn__label">Track with {carrier}</span>
            <Icon name="external" size={16} />
          </a>
        ) : null}
      </div>
      <span className="sr-only" role="status">
        {copied === "ok" ? "Tracking number copied" : ""}
      </span>
    </div>
  );
}
