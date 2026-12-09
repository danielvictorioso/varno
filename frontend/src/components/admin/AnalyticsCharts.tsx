import { useCallback, useId, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from "react";
import { Link } from "react-router";
import type { CategoryShare, TopProduct } from "@/api/adminInsights";
import { compactMoney, nearestIndex, niceMax, spreadIndexes, tickValues } from "@/components/admin/chartScale";
import { scrollRegion } from "@/components/admin/parts";
import { useWidth } from "@/components/admin/RevenueChart";
import { formatMoney } from "@/lib/format";

const HEIGHT = 220;
const PAD = { top: 16, right: 12, bottom: 28, left: 44 };

const dayLabel = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
const dayLong = new Intl.DateTimeFormat("en-US", { weekday: "short", month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
const monthLabel = new Intl.DateTimeFormat("en-US", { month: "short", year: "2-digit", timeZone: "UTC" });
const monthLong = new Intl.DateTimeFormat("en-US", { month: "long", year: "numeric", timeZone: "UTC" });

const at = (date: string) => new Date(`${date}T00:00:00Z`);

export type SeriesPoint = { date: string; value: number };

type SeriesProps = {
  /** Names the chart for assistive tech and the table view. */
  label: string;
  kind: "line" | "bars";
  unit: "money" | "count";
  monthly: boolean;
  points: SeriesPoint[];
  /** The prior period, aligned bucket by bucket with `points`; drawn as a dashed `--ink-faint` line. Absent or misaligned means no line. */
  previous?: SeriesPoint[];
  /** Name of what one bucket holds, for the table header ("Revenue", "Orders"). */
  valueHeading: string;
};

function formatValue(unit: "money" | "count", v: number): string {
  return unit === "money" ? formatMoney(v) : String(v);
}

/**
 * One hand-built SVG chart: line or bars, hairline gridlines, 3 or 5 x labels depending on width, a hover and arrow-key tooltip,
 * and a visible table behind the toggle. Ink for the current period, `--ink-faint` dashed for the reference, signal only on the latest line point.
 */
export function SeriesChart({ label, kind, unit, monthly, points, previous, valueHeading }: SeriesProps) {
  const [wrap, width] = useWidth();
  const [view, setView] = useState<"chart" | "table">("chart");
  const [active, setActive] = useState<number | null>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const headingId = useId();

  const n = points.length;
  const prev = kind === "line" && previous && previous.length === points.length && n > 0 ? previous : undefined;
  const dataMax = Math.max(0, ...points.map((p) => p.value), ...(prev ?? []).map((p) => p.value));
  const max = unit === "count" ? Math.max(1, Math.ceil(dataMax)) : niceMax(dataMax);
  const top = unit === "count" && max > 4 ? niceMax(max) : max;
  const innerW = Math.max(1, width - PAD.left - PAD.right);
  const innerH = HEIGHT - PAD.top - PAD.bottom;
  const yOf = (v: number) => PAD.top + innerH - (v / top) * innerH;
  const step = innerW / Math.max(1, n);
  const xOf = (i: number) => (kind === "bars" ? PAD.left + step * (i + 0.5) : PAD.left + (n <= 1 ? innerW / 2 : (i / (n - 1)) * innerW));
  const xs = points.map((_, i) => xOf(i));

  const fromPointer = useCallback(
    (e: PointerEvent<SVGSVGElement>) => {
      const box = svgRef.current?.getBoundingClientRect();
      if (!box) return;
      const i = nearestIndex(xs.map((x) => ({ x })), e.clientX - box.left);
      setActive(i >= 0 ? i : null);
    },
    [xs],
  );

  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const last = n - 1;
    if (last < 0) return;
    if (e.key === "ArrowRight" || e.key === "ArrowUp") setActive((a) => Math.min(last, (a ?? last) + 1));
    else if (e.key === "ArrowLeft" || e.key === "ArrowDown") setActive((a) => Math.max(0, (a ?? last) - 1));
    else if (e.key === "Home") setActive(0);
    else if (e.key === "End") setActive(last);
    else if (e.key === "Escape") setActive(null);
    else return;
    e.preventDefault();
  };

  const short = (d: string) => (monthly ? monthLabel.format(at(d)) : dayLabel.format(at(d)));
  const long = (d: string) => (monthly ? monthLong.format(at(d)) : dayLong.format(at(d)));
  const labelCount = width >= 560 ? (monthly ? 6 : 5) : monthly ? 3 : 3;
  const labelIdx = spreadIndexes(n, labelCount);
  const ticks = tickValues(top, unit === "count");
  const axis = (v: number) => (unit === "money" ? compactMoney(v) : String(v));

  const line = points.map((p, i) => `${i === 0 ? "M" : "L"}${(xs[i] ?? 0).toFixed(1)} ${yOf(p.value).toFixed(1)}`).join(" ");
  const prevLine = (prev ?? []).map((p, i) => `${i === 0 ? "M" : "L"}${(xs[i] ?? 0).toFixed(1)} ${yOf(p.value).toFixed(1)}`).join(" ");
  const barW = Math.max(1.5, Math.min(24, step * 0.7));
  const cur = active !== null ? points[active] : undefined;
  const curPrev = active !== null ? prev?.[active] : undefined;
  const curX = active !== null ? (xs[active] ?? 0) : 0;
  const tipLeft = Math.min(Math.max(curX, 70), width - 70);
  const lastIdx = n - 1;

  const legend: ReactNode = prev ? (
    <ul className="adm-keys" aria-label="Legend">
      <li>
        <svg width="20" height="8" aria-hidden="true">
          {kind === "line" ? <line x1="0" x2="20" y1="4" y2="4" stroke="var(--ink)" strokeWidth="2" /> : <rect x="0" y="0" width="20" height="8" fill="var(--ink)" />}
        </svg>
        <span>This period</span>
      </li>
      <li>
        <svg width="20" height="8" aria-hidden="true">
          <line x1="0" x2="20" y1="4" y2="4" stroke="var(--ink-faint)" strokeWidth="1" strokeDasharray="4 3" />
        </svg>
        <span>Previous period</span>
      </li>
    </ul>
  ) : null;

  return (
    <figure className="adm-fig" ref={wrap} aria-labelledby={headingId}>
      <figcaption className="adm-fig__head">
        <span className="adm-fig__title" id={headingId}>
          {label}
        </span>
        <button type="button" className="adm-fig__toggle" aria-pressed={view === "table"} onClick={() => setView((v) => (v === "chart" ? "table" : "chart"))}>
          {view === "chart" ? "View as table" : "View as chart"}
        </button>
      </figcaption>
      {legend}
      {view === "table" ? (
        <div className="adm-table-wrap adm-table-wrap--short" {...scrollRegion(`${label} table`)}>
          <table className="adm-table adm-table--fit adm-table--dense">
            <thead>
              <tr>
                <th scope="col">{monthly ? "Month" : "Day"}</th>
                <th scope="col" className="adm-num">
                  {valueHeading}
                </th>
                {prev ? (
                  <th scope="col" className="adm-num">
                    Previous period
                  </th>
                ) : null}
              </tr>
            </thead>
            <tbody>
              {points.map((p, i) => (
                <tr key={p.date}>
                  <th scope="row">{long(p.date)}</th>
                  <td className="adm-num tabular">{formatValue(unit, p.value)}</td>
                  {prev ? <td className="adm-num tabular">{formatValue(unit, prev[i]?.value ?? 0)}</td> : null}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div
          className="adm-chart__plot adm-fig__plot"
          role="slider"
          aria-roledescription="chart"
          aria-label={label}
          aria-orientation="horizontal"
          aria-valuemin={0}
          aria-valuemax={Math.max(0, n - 1)}
          aria-valuenow={active ?? Math.max(0, n - 1)}
          aria-valuetext={cur ? `${long(cur.date)}: ${formatValue(unit, cur.value)}${curPrev ? `, previous period ${formatValue(unit, curPrev.value)}` : ""}` : "Use the arrow keys to read each point"}
          tabIndex={0}
          onKeyDown={onKey}
          onBlur={() => setActive(null)}
        >
          <svg
            ref={svgRef}
            width={width}
            height={HEIGHT}
            viewBox={`0 0 ${width} ${HEIGHT}`}
            aria-hidden="true"
            onPointerMove={fromPointer}
            onPointerDown={fromPointer}
            onPointerLeave={() => setActive(null)}
          >
            {ticks.map((t) => (
              <g key={t}>
                <line x1={PAD.left} x2={width - PAD.right} y1={yOf(t)} y2={yOf(t)} stroke="var(--rule)" strokeWidth="1" />
                <text x={PAD.left - 8} y={yOf(t) + 4} textAnchor="end" className="adm-chart__tick">
                  {axis(t)}
                </text>
              </g>
            ))}
            {prevLine ? <path d={prevLine} fill="none" stroke="var(--ink-faint)" strokeWidth="1.5" strokeDasharray="4 3" strokeLinejoin="round" strokeLinecap="round" /> : null}
            {kind === "line" && line ? <path d={line} fill="none" stroke="var(--ink)" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" /> : null}
            {kind === "bars"
              ? points.map((p, i) => {
                  const h = Math.max(p.value > 0 ? 1 : 0, innerH - (yOf(p.value) - PAD.top));
                  const x = (xs[i] ?? 0) - barW / 2;
                  const y = PAD.top + innerH - h;
                  const r = barW >= 8 ? 4 : 0;
                  return h > 0 ? (
                    <path
                      key={p.date}
                      d={`M${x} ${PAD.top + innerH}V${y + r}${r ? `Q${x} ${y} ${x + r} ${y}H${x + barW - r}Q${x + barW} ${y} ${x + barW} ${y + r}` : `H${x + barW}`}V${PAD.top + innerH}Z`}
                      fill="var(--ink)"
                      fillOpacity={active === null || active === i ? 1 : 0.45}
                    />
                  ) : null;
                })
              : null}
            {labelIdx.map((i, k) => {
              const p = points[i];
              if (!p) return null;
              const anchor = k === 0 ? "start" : k === labelIdx.length - 1 && labelIdx.length > 1 ? "end" : "middle";
              const x = anchor === "start" ? Math.max(PAD.left - 8, (xs[i] ?? 0) - (kind === "bars" ? step / 2 : 0)) : (xs[i] ?? 0);
              return (
                <text key={p.date} x={x} y={HEIGHT - 8} textAnchor={anchor} className="adm-chart__tick">
                  {short(p.date)}
                </text>
              );
            })}
            {kind === "line" && lastIdx >= 0 && xs[lastIdx] !== undefined && points[lastIdx] ? (
              <circle cx={xs[lastIdx]} cy={yOf(points[lastIdx].value)} r="5" fill="var(--signal)" stroke="var(--surface)" strokeWidth="2" />
            ) : null}
            {cur && kind === "line" ? (
              <g>
                <line x1={curX} x2={curX} y1={PAD.top} y2={PAD.top + innerH} stroke="var(--ink-muted)" strokeWidth="1" />
                <circle cx={curX} cy={yOf(cur.value)} r="4.5" fill="var(--surface)" stroke="var(--ink)" strokeWidth="2" />
              </g>
            ) : null}
          </svg>
          {cur ? (
            <div className="adm-chart__tip" style={{ left: tipLeft }} role="status">
              <span className="adm-chart__tip-date">{long(cur.date)}</span>
              <span className="adm-chart__tip-value tabular">{formatValue(unit, cur.value)}</span>
              {curPrev ? (
                <span className="adm-chart__tip-prev tabular">
                  {formatValue(unit, curPrev.value)} previous ({long(curPrev.date)})
                </span>
              ) : null}
            </div>
          ) : null}
        </div>
      )}
    </figure>
  );
}

/* ---------- Top products ---------- */

/** Ranked table; the bar behind each revenue figure is ink at 20% and scales to the best seller. */
export function TopProductsTable({ rows }: { rows: TopProduct[] }) {
  const best = Math.max(1, ...rows.map((r) => r.cents));
  return (
    <div className="adm-table-wrap" {...scrollRegion("Top products")}>
      <table className="adm-table adm-table--fit adm-table--dense adm-top">
        <thead>
          <tr>
            <th scope="col" className="adm-top__rank">
              <span className="sr-only">Rank</span>
              <span aria-hidden="true">#</span>
            </th>
            <th scope="col">Product</th>
            <th scope="col" className="adm-num">
              Units
            </th>
            <th scope="col" className="adm-num adm-top__rev">
              Revenue
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={r.productId}>
              <td className="adm-top__rank tabular adm-muted">{i + 1}</td>
              <th scope="row" className="adm-cell-strong">
                <Link to={`/admin/products/${r.productId}`} className="adm-link">
                  <span className="adm-cell-wrap">{r.name}</span>
                </Link>
              </th>
              <td className="adm-num tabular">{r.units}</td>
              <td className="adm-num adm-top__rev tabular">
                <div className="adm-top__cell">
                  <span className="adm-top__track" aria-hidden="true">
                    <span className="adm-top__bar" style={{ width: `${Math.max(2, (r.cents / best) * 100)}%` }} />
                  </span>
                  <span className="adm-top__val">{formatMoney(r.cents)}</span>
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/* ---------- Category mix ---------- */

const MIX_STEPS = [1, 0.7, 0.48, 0.3, 0.16];

/** One horizontal stacked bar (2px surface gaps) with a labelled row per category: swatch, name, share, revenue. More than five fold into "Other". */
export function CategoryMix({ rows }: { rows: CategoryShare[] }) {
  const sorted = [...rows].sort((a, b) => b.cents - a.cents);
  const head = sorted.slice(0, MIX_STEPS.length - (sorted.length > MIX_STEPS.length ? 1 : 0));
  const rest = sorted.slice(head.length);
  const parts = rest.length ? [...head, { slug: "other", name: "Other", cents: rest.reduce((s, r) => s + r.cents, 0) }] : head;
  const total = parts.reduce((s, r) => s + r.cents, 0);
  if (total <= 0) return <p className="adm-muted">No category sales in this range.</p>;
  const pct = (c: number) => `${((c / total) * 100).toFixed(1)}%`;
  return (
    <div className="adm-mix">
      <div className="adm-mix__bar" role="img" aria-label={parts.map((p) => `${p.name} ${pct(p.cents)}`).join(", ")}>
        {parts.map((p, i) => (
          <span key={p.slug} style={{ flexGrow: p.cents, background: "var(--ink)", opacity: MIX_STEPS[i] ?? 0.16 }} />
        ))}
      </div>
      <ul className="adm-mix__rows">
        {parts.map((p, i) => (
          <li key={p.slug}>
            <span className="adm-mix__swatch" style={{ background: "var(--ink)", opacity: MIX_STEPS[i] ?? 0.16 }} aria-hidden="true" />
            <span className="adm-mix__name">{p.name}</span>
            <span className="adm-mix__pct tabular">{pct(p.cents)}</span>
            <span className="adm-mix__val tabular">{formatMoney(p.cents)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
