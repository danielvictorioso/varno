import { Link } from "react-router";
import { useAdminSummary, type AdminSummary } from "@/api/admin";
import { RevenueChart, StatusBar } from "@/components/admin/RevenueChart";
import { StockEdit } from "@/components/admin/StockEdit";
import { EmptyState, ErrorState, PageHead, scrollRegion } from "@/components/admin/parts";
import { Skeleton } from "@/components/primitives/Skeleton";
import { formatMoney } from "@/lib/format";
import { useDocumentTitle } from "@/lib/useDocumentTitle";

function Stats({ s }: { s: AdminSummary }) {
  const awaiting = s.ordersByStatus.paid ?? 0;
  const items = [
    { label: "Revenue, 30 days", value: formatMoney(s.revenue30dCents) },
    { label: "Orders, 30 days", value: String(s.orders30d) },
    { label: "Paid, awaiting fulfilment", value: String(awaiting) },
    { label: "Low stock", value: String(s.lowStock.length) },
  ];
  return (
    <dl className="adm-stats">
      {items.map((i) => (
        <div className="adm-stat" key={i.label}>
          <dt>{i.label}</dt>
          <dd className="tabular">{i.value}</dd>
        </div>
      ))}
    </dl>
  );
}

function LowStock({ rows }: { rows: AdminSummary["lowStock"] }) {
  if (rows.length === 0) return <EmptyState title="Nothing is running low" body="Variants with three or fewer available show up here." />;
  return (
    <div className="adm-table-wrap" {...scrollRegion("Low stock variants")}>
      <table className="adm-table">
        <thead>
          <tr>
            <th scope="col">Product</th>
            <th scope="col">Variant</th>
            <th scope="col" className="adm-num">
              Available
            </th>
            <th scope="col" className="adm-actions-col">
              <span className="sr-only">Edit</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.variantId}>
              <th scope="row" className="adm-cell-strong">
                {r.productName}
              </th>
              <td>
                <span className="adm-cell-wrap">{r.variantName}</span>
                <span className="adm-sku">{r.sku}</span>
              </td>
              <td className="adm-num tabular">
                <span className={r.available === 0 ? "adm-zero" : undefined}>{r.available}</span>
              </td>
              <td className="adm-actions-col">
                <StockEdit variantId={r.variantId} current={r.available} label={`${r.productName}, ${r.variantName}`} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function SummaryPage() {
  useDocumentTitle("Admin summary");
  const q = useAdminSummary();
  const s = q.data;
  return (
    <>
      <PageHead title="Summary" lede="The last 30 days at a glance." />
      {q.isError && !s ? <ErrorState error={q.error} onRetry={() => void q.refetch()} /> : null}
      {q.isPending ? (
        <div className="adm-load" role="status" aria-label="Loading summary">
          <Skeleton height={88} />
          <Skeleton height={264} />
          <Skeleton height={120} />
        </div>
      ) : null}
      {s ? (
        <>
          <Stats s={s} />
          <section className="adm-section" aria-labelledby="rev-h">
            <div className="adm-section__head">
              <h2 className="adm-h2" id="rev-h">
                Revenue
              </h2>
              <Link to="/admin/analytics" className="adm-link">
                Open analytics
              </Link>
            </div>
            <RevenueChart data={s.revenueByDay} />
          </section>
          <section className="adm-section" aria-labelledby="status-h">
            <div className="adm-section__titles">
              <h2 className="adm-h2" id="status-h">
                Orders by status
              </h2>
              <p className="adm-muted adm-section__sub">All orders</p>
            </div>
            <StatusBar counts={s.ordersByStatus} />
          </section>
          <section className="adm-section" aria-labelledby="low-h">
            <h2 className="adm-h2" id="low-h">
              Low stock
            </h2>
            <LowStock rows={s.lowStock} />
          </section>
        </>
      ) : null}
    </>
  );
}
