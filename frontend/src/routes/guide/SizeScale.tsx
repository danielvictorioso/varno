/** Hairline diagrams at the CSS reference scale (96 px per inch), which is close to life size on most screens. */
const PX_PER_MM = 96 / 25.4;
const mm = (n: number) => n * PX_PER_MM;

export function CaseSizeScale({ sizes }: { sizes: number[] }) {
  const list = [...new Set(sizes)].sort((a, b) => a - b);
  if (list.length === 0) return null;
  const max = list[list.length - 1] ?? 0;
  const R = mm(max) / 2;
  const pad = 8;
  // One 16px line per label, so labels never overlap however many sizes there are.
  const step = 16;
  const cx = R + pad;
  const cy = Math.max(R * 2, list.length * step) / 2 + pad;
  const labelX = cx * 2 + 24;
  const height = Math.max(R * 2, list.length * step) + pad * 2;
  const width = labelX + 64;
  return (
    <svg className="scale" width={width} height={height} viewBox={`0 0 ${width} ${height}`} role="img" aria-label={`Case sizes from ${list[0]} to ${max} millimetres drawn as nested outlines`}>
      {list.map((s, i) => {
        const r = mm(s) / 2;
        // Each label sits on its own line and a leader runs to the point where that ring crosses the line.
        const dy = (i - (list.length - 1) / 2) * step;
        const x = cx + Math.sqrt(Math.max(r * r - dy * dy, 0));
        return (
          <g key={s}>
            <circle cx={cx} cy={cy} r={r} fill="none" stroke="var(--rule-strong)" strokeWidth="1" />
            <line x1={x} y1={cy + dy} x2={labelX - 6} y2={cy + dy} stroke="var(--ink)" strokeWidth="1" />
            <text x={labelX} y={cy + dy + 4} fill="var(--ink)" fontSize="12" style={{ fontVariantNumeric: "tabular-nums" }}>
              {s} mm
            </text>
          </g>
        );
      })}
      <circle cx={cx} cy={cy} r="1.5" fill="var(--ink)" />
    </svg>
  );
}

export function LugWidthScale({ widths }: { widths: number[] }) {
  const list = [...new Set(widths)].sort((a, b) => a - b);
  if (list.length === 0) return null;
  const max = list[list.length - 1] ?? 0;
  const row = 32;
  const width = mm(max) + 80;
  const height = list.length * row + 8;
  return (
    <svg className="scale" width={width} height={height} viewBox={`0 0 ${width} ${height}`} role="img" aria-label={`Lug widths of ${list.join(", ")} millimetres drawn as measured gaps`}>
      {list.map((w, i) => {
        const y = 8 + i * row + row / 2;
        const x2 = mm(w) + 4;
        return (
          <g key={w}>
            <line x1="4" y1={y} x2={x2} y2={y} stroke="var(--ink)" strokeWidth="1" />
            <line x1="4" y1={y - 6} x2="4" y2={y + 6} stroke="var(--rule-strong)" strokeWidth="1" />
            <line x1={x2} y1={y - 6} x2={x2} y2={y + 6} stroke="var(--rule-strong)" strokeWidth="1" />
            <text x={mm(max) + 20} y={y + 4} fill="var(--ink)" fontSize="12" style={{ fontVariantNumeric: "tabular-nums" }}>
              {w} mm
            </text>
          </g>
        );
      })}
    </svg>
  );
}
