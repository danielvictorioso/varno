export type ChartPoint = { date: string; cents: number };
export type Plotted = { x: number; y: number; date: string; cents: number };
export type Plot = {
  width: number;
  height: number;
  max: number;
  ticks: number[];
  points: Plotted[];
  line: string;
  area: string;
};

/** Rounds `v` up to a 1, 2 or 5 times a power of ten so axis labels read cleanly. Never returns less than 1. */
export function niceMax(v: number): number {
  if (!Number.isFinite(v) || v <= 1) return 1;
  const pow = 10 ** Math.floor(Math.log10(v));
  const n = v / pow;
  const step = n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10;
  return step * pow;
}

export type Pad = { top: number; right: number; bottom: number; left: number };

/** Maps a series onto an SVG box. The line and area share the same coordinates. */
export function plotSeries(data: ChartPoint[], width: number, height: number, pad: Pad): Plot {
  const max = niceMax(Math.max(0, ...data.map((d) => d.cents)));
  const innerW = Math.max(1, width - pad.left - pad.right);
  const innerH = Math.max(1, height - pad.top - pad.bottom);
  const n = data.length;
  const points: Plotted[] = data.map((d, i) => ({
    x: pad.left + (n <= 1 ? innerW / 2 : (i / (n - 1)) * innerW),
    y: pad.top + innerH - (d.cents / max) * innerH,
    date: d.date,
    cents: d.cents,
  }));
  const fmt = (n2: number) => Math.round(n2 * 100) / 100;
  const line = points.map((p, i) => `${i === 0 ? "M" : "L"}${fmt(p.x)} ${fmt(p.y)}`).join(" ");
  const base = pad.top + innerH;
  const first = points[0];
  const last = points[points.length - 1];
  const area = first && last ? `${line} L${fmt(last.x)} ${fmt(base)} L${fmt(first.x)} ${fmt(base)} Z` : "";
  const ticks = [0, max / 2, max];
  return { width, height, max, ticks, points, line, area };
}

/** Index of the point whose x is closest to `x`, or -1 for an empty series. */
export function nearestIndex(points: { x: number }[], x: number): number {
  let best = -1;
  let dist = Infinity;
  points.forEach((p, i) => {
    const d = Math.abs(p.x - x);
    if (d < dist) {
      dist = d;
      best = i;
    }
  });
  return best;
}

export type Segment = { key: string; count: number; pct: number };

/** Share of each non-empty key as percentages that add up to 100. */
export function segmentShares(counts: Record<string, number>, order: string[]): Segment[] {
  const total = order.reduce((s, k) => s + (counts[k] ?? 0), 0);
  if (total === 0) return [];
  return order
    .filter((k) => (counts[k] ?? 0) > 0)
    .map((k) => ({ key: k, count: counts[k] ?? 0, pct: ((counts[k] ?? 0) / total) * 100 }));
}
