import { useEffect, useState } from "react";

export function ReservationTimer({ expiresAt, onExpire }: { expiresAt: string; onExpire: () => void }) {
  const end = new Date(expiresAt).getTime();
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);
  const left = Math.max(0, Math.round((end - now) / 1000));
  useEffect(() => {
    if (left === 0) onExpire();
  }, [left, onExpire]);
  const total = 15 * 60;
  const r = 15;
  const c = 2 * Math.PI * r;
  const urgent = left < 120;
  const mm = String(Math.floor(left / 60)).padStart(2, "0");
  const ss = String(left % 60).padStart(2, "0");
  return (
    <div className={`timer${urgent ? " timer--urgent" : ""}`} role="timer" aria-label={`Reservation held for ${mm} minutes ${ss} seconds`}>
      <svg width="40" height="40" viewBox="0 0 40 40" aria-hidden="true">
        <circle cx="20" cy="20" r={r} fill="none" stroke="var(--rule)" strokeWidth="1" />
        <circle
          cx="20"
          cy="20"
          r={r}
          fill="none"
          stroke={urgent ? "var(--danger)" : "var(--signal)"}
          strokeWidth="2"
          strokeLinecap="round"
          strokeDasharray={`${(c * left) / total} ${c}`}
          transform="rotate(-90 20 20)"
        />
      </svg>
      <span>
        <span className="timer__label">Your items are held for</span>
        <strong className="tabular timer__time">
          {mm}:{ss}
        </strong>
      </span>
    </div>
  );
}
