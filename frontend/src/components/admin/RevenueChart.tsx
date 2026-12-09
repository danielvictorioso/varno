import { useCallback, useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { formatMoney } from "@/lib/format";
import { nearestIndex, plotSeries, segmentShares, type ChartPoint } from "@/components/admin/chartScale";
import { STATUS_LABEL } from "@/lib/format";
import type { OrderStatus } from "@/api/types";

const HEIGHT = 240;
const PAD = { top: 16, right: 16, bottom: 28, left: 56 };

const shortDate = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
const longDate = new Intl.DateTimeFormat("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" });

function parse(date: string): Date {
  return new Date(`${date}T00:00:00Z`);
}

export function useWidth() {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(640);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => setWidth(Math.max(240, Math.floor(el.clientWidth)));
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, width] as const;
}

/** 30-day revenue as inline SVG: ink line, light area, hover or focus tooltip, hidden data table for screen readers. */
export function RevenueChart({ data }: { data: ChartPoint[] }) {
  const [wrap, width] = useWidth();
  const [active, setActive] = useState<number | null>(null);
  const plot = plotSeries(data, width, HEIGHT, PAD);
  const svgRef = useRef<SVGSVGElement>(null);

  const fromPointer = useCallback(
    (e: PointerEvent<SVGSVGElement>) => {
      const box = svgRef.current?.getBoundingClientRect();
      if (!box) return;
      const i = nearestIndex(plot.points, e.clientX - box.left);
      setActive(i >= 0 ? i : null);
    },
    [plot.points],
  );

  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const last = data.length - 1;
    if (last < 0) return;
    if (e.key === "ArrowRight" || e.key === "ArrowUp") setActive((a) => Math.min(last, (a ?? last) + 1));
    else if (e.key === "ArrowLeft" || e.key === "ArrowDown") setActive((a) => Math.max(0, (a ?? last) - 1));
    else if (e.key === "Home") setActive(0);
    else if (e.key === "End") setActive(last);
    else if (e.key === "Escape") setActive(null);
    else return;
    e.preventDefault();
  };

  const pt = active !== null ? plot.points[active] : undefined;
  const mid = Math.floor((data.length - 1) / 2);
  const labelIdx = data.length > 1 ? [0, mid, data.length - 1] : [0];
  const tipLeft = pt ? Math.min(Math.max(pt.x, 64), width - 64) : 0;

  return (
    <div className="adm-chart" ref={wrap}>
      <div
        className="adm-chart__plot"
        role="slider"
        aria-roledescription="revenue chart"
        aria-label="Revenue by day, last 30 days"
        aria-orientation="horizontal"
        aria-valuemin={0}
        aria-valuemax={Math.max(0, data.length - 1)}
        aria-valuenow={active ?? Math.max(0, data.length - 1)}
        aria-valuetext={pt ? `${longDate.format(parse(pt.date))}: ${formatMoney(pt.cents)}` : "Use the arrow keys to read each day"}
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
          {plot.ticks.map((t) => {
            const y = PAD.top + (HEIGHT - PAD.top - PAD.bottom) * (1 - t / plot.max);
            return (
              <g key={t}>
                <line x1={PAD.left} x2={width - PAD.right} y1={y} y2={y} stroke="var(--rule)" strokeWidth="1" />
                <text x={PAD.left - 8} y={y + 4} textAnchor="end" className="adm-chart__tick">
                  {formatMoney(t)}
                </text>
              </g>
            );
          })}
          {plot.area ? <path d={plot.area} fill="var(--ink)" fillOpacity="0.07" /> : null}
          {plot.line ? <path d={plot.line} fill="none" stroke="var(--ink)" strokeWidth="1.5" strokeLinejoin="round" strokeLinecap="round" /> : null}
          {labelIdx.map((i, k) => {
            const p = plot.points[i];
            const d = data[i];
            if (!p || !d) return null;
            return (
              <text key={i} x={p.x} y={HEIGHT - 8} textAnchor={k === 0 ? "start" : k === labelIdx.length - 1 && labelIdx.length > 1 ? "end" : "middle"} className="adm-chart__tick">
                {shortDate.format(parse(d.date))}
              </text>
            );
          })}
          {pt ? (
            <g>
              <line x1={pt.x} x2={pt.x} y1={PAD.top} y2={HEIGHT - PAD.bottom} stroke="var(--ink-muted)" strokeWidth="1" />
              <circle cx={pt.x} cy={pt.y} r="4.5" fill="var(--surface)" stroke="var(--ink)" strokeWidth="1.5" />
            </g>
          ) : null}
        </svg>
        {pt ? (
          <div className="adm-chart__tip" style={{ left: tipLeft }} role="status">
            <span className="adm-chart__tip-date">{longDate.format(parse(pt.date))}</span>
            <span className="adm-chart__tip-value tabular">{formatMoney(pt.cents)}</span>
          </div>
        ) : null}
      </div>
      <div className="sr-only"><table>
        <caption>Revenue by day, last 30 days</caption>
        <thead>
          <tr>
            <th scope="col">Date</th>
            <th scope="col">Revenue</th>
          </tr>
        </thead>
        <tbody>
          {data.map((d) => (
            <tr key={d.date}>
              <th scope="row">{longDate.format(parse(d.date))}</th>
              <td>{formatMoney(d.cents)}</td>
            </tr>
          ))}
        </tbody>
      </table></div>
    </div>
  );
}

const STATUS_ORDER: OrderStatus[] = ["pending_payment", "paid", "fulfilled", "shipped", "delivered", "cancelled", "expired"];
const STATUS_FILL: Record<OrderStatus, string> = {
  pending_payment: "var(--warning)",
  paid: "var(--info)",
  fulfilled: "#5b84ad",
  shipped: "#9db7d1",
  delivered: "var(--success)",
  cancelled: "var(--danger)",
  expired: "var(--ink-faint)",
};

/** Orders by status as one segmented bar with a legend. Colours are semantic, never the signal orange. */
export function StatusBar({ counts }: { counts: Record<OrderStatus, number> }) {
  const segs = segmentShares(counts, STATUS_ORDER);
  const total = segs.reduce((s, x) => s + x.count, 0);
  if (total === 0) return <p className="adm-muted">No orders yet.</p>;
  return (
    <div className="adm-statusbar">
      <div className="adm-statusbar__bar" role="img" aria-label={segs.map((s) => `${STATUS_LABEL[s.key]} ${s.count}`).join(", ")}>
        {segs.map((s) => (
          <span key={s.key} style={{ width: `${s.pct}%`, background: STATUS_FILL[s.key as OrderStatus] }} />
        ))}
      </div>
      <ul className="adm-legend">
        {STATUS_ORDER.map((k) => (
          <li key={k}>
            <span className="adm-legend__swatch" style={{ background: STATUS_FILL[k] }} aria-hidden="true" />
            <span>{STATUS_LABEL[k]}</span>
            <span className="tabular adm-legend__n">{counts[k] ?? 0}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
