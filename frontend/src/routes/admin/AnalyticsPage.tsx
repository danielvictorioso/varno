import { useState } from "react";
import { ANALYTICS_RANGES, useAnalytics, type Analytics, type AnalyticsRange, type AnalyticsTotals } from "@/api/adminInsights";
import { CategoryMix, SeriesChart, TopProductsTable } from "@/components/admin/AnalyticsCharts";
import { formatPercent, kpiDelta, type KpiKey } from "@/components/admin/insights";
import { EmptyState, ErrorState, PageHead } from "@/components/admin/parts";
import { StatusBar } from "@/components/admin/RevenueChart";
import { Skeleton } from "@/components/primitives/Skeleton";
import { formatMoney } from "@/lib/format";
import { useDocumentTitle } from "@/lib/useDocumentTitle";

const KPIS: { key: KpiKey; label: string; format: (v: number) => string }[] = [
  { key: "revenueCents", label: "Revenue", format: formatMoney },
  { key: "orders", label: "Orders", format: (v) => String(v) },
  { key: "aovCents", label: "Average order", format: formatMoney },
  { key: "refundedCents", label: "Refunded", format: formatMoney },
  { key: "returnRate", label: "Return rate", format: formatPercent },
  { key: "newCustomers", label: "New customers", format: (v) => String(v) },
];

const ARROW = { up: "▲", down: "▼" } as const;

export function Kpis({ totals, previous }: { totals: AnalyticsTotals; previous: AnalyticsTotals }) {
  return (
    <dl className="adm-kpis">
      {KPIS.map((k) => {
        const d = kpiDelta(k.key, totals[k.key], previous[k.key]);
        return (
          <div className="adm-kpi" key={k.key}>
            <dt>{k.label}</dt>
            <dd className="tabular">{k.format(totals[k.key])}</dd>
            <dd className={`adm-delta adm-delta--${d.tone} tabular`}>
              {d.arrow ? (
                <span className="adm-delta__arrow" aria-hidden="true">
                  {ARROW[d.arrow]}
                </span>
              ) : null}
              <span aria-hidden="true">{d.text}</span>
              <span className="sr-only">{d.spoken}</span>
              <span className="adm-delta__vs" aria-hidden="true">
                {" "}
                vs previous
              </span>
            </dd>
          </div>
        );
      })}
    </dl>
  );
}

export function RangeControl({ value, onChange }: { value: AnalyticsRange; onChange: (r: AnalyticsRange) => void }) {
  return (
    <div className="adm-range" role="group" aria-label="Date range">
      {ANALYTICS_RANGES.map((r) => (
        <button key={r.value} type="button" className="adm-range__opt" aria-pressed={value === r.value} onClick={() => onChange(r.value)}>
          {r.label}
        </button>
      ))}
    </div>
  );
}


function Body({ data }: { data: Analytics }) {
  const monthly = data.range === "12m";
  const buckets = data.revenueSeries.length || 1;
  const noun = monthly ? "month" : "day";
  const prevAvg = Math.round(data.previous.revenueCents / buckets);
  return (
    <>
      <Kpis totals={data.totals} previous={data.previous} />
      <section className="adm-section" aria-labelledby="an-rev">
        <h2 className="adm-h2" id="an-rev">
          Revenue
        </h2>
        <SeriesChart
          label={`Revenue per ${noun}`}
          kind="line"
          unit="money"
          monthly={monthly}
          valueHeading="Revenue"
          points={data.revenueSeries.map((p) => ({ date: p.date, value: p.cents }))}
          reference={{ value: prevAvg, legend: `Previous period, average per ${noun} (${formatMoney(prevAvg)})` }}
        />
      </section>
      <section className="adm-section" aria-labelledby="an-ord">
        <h2 className="adm-h2" id="an-ord">
          Orders
        </h2>
        <SeriesChart
          label={`Orders per ${noun}`}
          kind="bars"
          unit="count"
          monthly={monthly}
          valueHeading="Orders"
          points={data.revenueSeries.map((p) => ({ date: p.date, value: p.orders }))}
        />
      </section>
      <div className="adm-split">
        <section className="adm-section" aria-labelledby="an-top">
          <h2 className="adm-h2" id="an-top">
            Top products
          </h2>
          {data.topProducts.length > 0 ? <TopProductsTable rows={data.topProducts} /> : <p className="adm-muted">No product sales in this range.</p>}
        </section>
        <div className="adm-split__side">
          <section className="adm-section" aria-labelledby="an-cat">
            <h2 className="adm-h2" id="an-cat">
              Category mix
            </h2>
            <CategoryMix rows={data.byCategory} />
          </section>
          <section className="adm-section" aria-labelledby="an-status">
            <h2 className="adm-h2" id="an-status">
              Orders by status
            </h2>
            <StatusBar counts={data.statusMix} />
          </section>
        </div>
      </div>
    </>
  );
}

export function AnalyticsPage() {
  useDocumentTitle("Analytics");
  const [range, setRange] = useState<AnalyticsRange>("30d");
  const q = useAnalytics(range);
  const data = q.data;
  const stale = q.isPlaceholderData;
  const empty = data && data.totals.orders === 0 && data.revenueSeries.every((p) => p.orders === 0);
  return (
    <>
      <PageHead title="Analytics" lede="Net revenue after refunds, compared with the period before.">
        <RangeControl value={range} onChange={setRange} />
      </PageHead>
      {q.isError && !data ? <ErrorState error={q.error} onRetry={() => void q.refetch()} /> : null}
      {q.isPending ? (
        <div className="adm-load" role="status" aria-label="Loading analytics">
          <Skeleton height={96} />
          <Skeleton height={260} />
          <Skeleton height={260} />
        </div>
      ) : null}
      {q.isError && data ? <ErrorState error={q.error} onRetry={() => void q.refetch()} /> : null}
      {data && empty ? <EmptyState title="No sales in this range" body="Paid orders show up here as they come in. Try a longer range." /> : null}
      {data && !empty ? (
        <div className={`adm-insights${stale ? " adm-dim" : ""}`} aria-busy={stale || undefined}>
          <Body data={data} />
        </div>
      ) : null}
    </>
  );
}
