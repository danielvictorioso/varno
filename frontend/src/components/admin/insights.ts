import type { AnalyticsTotals, AuditEntry } from "@/api/adminInsights";

export type KpiKey = keyof AnalyticsTotals;
export type DeltaTone = "good" | "bad" | "flat" | "none";
export type Delta = { text: string; tone: DeltaTone; arrow: "up" | "down" | null; spoken: string; noPrevious?: true };

/** Metrics where a rise is bad news, so the colour flips. */
const LOWER_IS_BETTER: KpiKey[] = ["refundedCents", "returnRate"];

/**
 * Change versus the previous period as signed text. Rises on cost-like metrics (refunds, return rate) read as `bad`.
 * With nothing to compare against there is no percentage: "None in the previous period" when the figure appeared, nothing when both are zero.
 */
export function kpiDelta(key: KpiKey, current: number, previous: number): Delta {
  if (previous === 0) {
    return current === 0
      ? { text: "No change", tone: "none", arrow: null, spoken: "No change from the previous period" }
      : { text: "None in the previous period", tone: "none", arrow: null, spoken: "No sales in the previous period to compare with", noPrevious: true };
  }
  const pct = ((current - previous) / previous) * 100;
  const rounded = Math.round(pct * 10) / 10;
  if (rounded === 0) return { text: "0.0%", tone: "flat", arrow: null, spoken: "No change from the previous period" };
  const up = rounded > 0;
  const bad = LOWER_IS_BETTER.includes(key) ? up : !up;
  const text = `${up ? "+" : "-"}${Math.abs(rounded).toFixed(1)}%`;
  return { text, tone: bad ? "bad" : "good", arrow: up ? "up" : "down", spoken: `${up ? "Up" : "Down"} ${Math.abs(rounded).toFixed(1)} percent from the previous period` };
}

export function formatPercent(fraction: number): string {
  return `${(fraction * 100).toFixed(1)}%`;
}

const dayKey = new Intl.DateTimeFormat("en-CA", { year: "numeric", month: "2-digit", day: "2-digit" });
const dayHeading = new Intl.DateTimeFormat("en-US", { weekday: "long", month: "long", day: "numeric", year: "numeric" });
const clock = new Intl.DateTimeFormat("en-US", { hour: "numeric", minute: "2-digit" });

/** The local calendar day (YYYY-MM-DD) an ISO instant falls on. */
export function localDay(iso: string): string {
  return dayKey.format(new Date(iso));
}

export function formatDayHeading(iso: string): string {
  return dayHeading.format(new Date(iso));
}

export function formatClock(iso: string): string {
  return clock.format(new Date(iso));
}

export type AuditDay = { day: string; heading: string; entries: AuditEntry[] };

/** Groups entries (already newest first) into consecutive local days, keeping their order. */
export function groupByDay(entries: AuditEntry[]): AuditDay[] {
  const groups: AuditDay[] = [];
  for (const e of entries) {
    const day = localDay(e.createdAt);
    const last = groups[groups.length - 1];
    if (last && last.day === day) last.entries.push(e);
    else groups.push({ day, heading: formatDayHeading(e.createdAt), entries: [e] });
  }
  return groups;
}

/** A change value as plain text; empty values read as "none". */
export function changeText(v: unknown): string {
  if (v === null || v === undefined || v === "") return "none";
  if (typeof v === "string") return v;
  if (typeof v === "number" || typeof v === "boolean") return String(v);
  return JSON.stringify(v);
}

/** Where an audit row's entity lives in the admin area, or null when it has no page. */
export function entityLink(e: Pick<AuditEntry, "entityType" | "entityId">): string | null {
  switch (e.entityType) {
    case "order":
      return `/admin/orders/${e.entityId}`;
    case "product":
      return e.entityId === "featured" ? "/admin/featured" : `/admin/products/${e.entityId}`;
    case "collection":
      return `/admin/collections/${e.entityId}`;
    case "return":
      return `/admin/returns/${e.entityId}`;
    case "review":
      return "/admin/reviews";
    default:
      return null;
  }
}

export const ENTITY_TYPES: { value: string; label: string }[] = [
  { value: "order", label: "Orders" },
  { value: "product", label: "Products" },
  { value: "variant", label: "Stock" },
  { value: "collection", label: "Collections" },
  { value: "return", label: "Returns" },
  { value: "review", label: "Reviews" },
  { value: "user", label: "Team" },
  { value: "media", label: "Uploads" },
];
