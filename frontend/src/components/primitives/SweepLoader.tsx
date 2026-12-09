export function SweepLoader({ label, size = 28 }: { label: string; size?: number }) {
  const r = 11;
  const c = 2 * Math.PI * r;
  return (
    <span className="sweep" role="status">
      <svg className="sweep__svg" width={size} height={size} viewBox="0 0 28 28" aria-hidden="true">
        <circle cx="14" cy="14" r={r} fill="none" stroke="var(--rule)" strokeWidth="1" />
        <circle
          className="sweep__arc"
          cx="14"
          cy="14"
          r={r}
          fill="none"
          stroke="var(--signal)"
          strokeWidth="2"
          strokeLinecap="round"
          strokeDasharray={`${c * 0.25} ${c}`}
        />
      </svg>
      <span className="sweep__label">{label}</span>
    </span>
  );
}
