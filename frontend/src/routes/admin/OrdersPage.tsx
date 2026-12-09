import { Link } from "react-router";
import { ORDER_STATUSES, useAdminOrders, type AdminOrderRow } from "@/api/admin";
import type { OrderStatus } from "@/api/types";
import { EmptyState, ErrorState, PageHead, RowSkeleton, ShowMore, StatusTag, scrollRegion } from "@/components/admin/parts";
import { Button } from "@/components/primitives/Button";
import { Select } from "@/components/primitives/Field";
import { STATUS_LABEL, formatDateTime, formatMoney } from "@/lib/format";
import { useDocumentTitle } from "@/lib/useDocumentTitle";
import { useUrlEnum, useUrlSearch } from "@/routes/admin/useUrlFilters";

const FILTERS = ["", ...ORDER_STATUSES] as const;
type Filter = "" | OrderStatus;

function Row({ o }: { o: AdminOrderRow }) {
  return (
    <tr>
      <th scope="row" className="adm-cell-strong">
        <Link to={`/admin/orders/${o.id}`} className="adm-link tabular">
          {o.number}
        </Link>
      </th>
      <td className="adm-nowrap">{formatDateTime(o.createdAt)}</td>
      <td>
        <span className="adm-cell-wrap">{o.email}</span>
      </td>
      <td className="adm-num tabular">{o.itemCount}</td>
      <td className="adm-num tabular">{formatMoney(o.totalCents)}</td>
      <td>
        <StatusTag status={o.status} />
      </td>
    </tr>
  );
}

export function OrdersPage() {
  useDocumentTitle("Admin orders");
  const search = useUrlSearch();
  const [status, setStatus] = useUrlEnum<Filter>("status", FILTERS, "");
  const list = useAdminOrders(search.query, status);
  const rows = list.data?.pages.flatMap((p) => p.items) ?? [];
  const filtered = Boolean(search.query || status);

  return (
    <>
      <PageHead title="Orders" />
      <div className="adm-toolbar">
        <input
          className="input adm-search"
          type="search"
          aria-label="Search orders by number or email"
          placeholder="Order number or email"
          value={search.text}
          onChange={(e) => search.onChange(e.target.value)}
        />
        <div className="adm-toolbar__select">
          <Select label="Status" value={status} onChange={(e) => setStatus(e.target.value as Filter)}>
            <option value="">All statuses</option>
            {ORDER_STATUSES.map((s) => (
              <option key={s} value={s}>
                {STATUS_LABEL[s]}
              </option>
            ))}
          </Select>
        </div>
      </div>

      {list.isPending ? <RowSkeleton rows={8} cols={6} /> : null}
      {list.isError && rows.length === 0 ? <ErrorState error={list.error} onRetry={() => void list.refetch()} /> : null}
      {list.isSuccess && rows.length === 0 ? (
        <EmptyState
          title={filtered ? "No orders match" : "No orders yet"}
          body={filtered ? "Try a different number, email or status." : "Orders appear here as customers check out."}
          action={
            filtered ? (
              <Button
                variant="secondary"
                size="sm"
                onClick={() => {
                  search.clear();
                  setStatus("");
                }}
              >
                Clear filters
              </Button>
            ) : undefined
          }
        />
      ) : null}
      {rows.length > 0 ? (
        <div className={`adm-table-wrap adm-table-wrap--sticky${list.isPlaceholderData ? " adm-dim" : ""}`} {...scrollRegion("Orders table")}>
          <table className="adm-table adm-table--dense">
            <thead>
              <tr>
                <th scope="col">Order</th>
                <th scope="col">Placed</th>
                <th scope="col">Customer</th>
                <th scope="col" className="adm-num">
                  Items
                </th>
                <th scope="col" className="adm-num">
                  Total
                </th>
                <th scope="col">Status</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((o) => (
                <Row key={o.id} o={o} />
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
      <ShowMore shown={rows.length} hasMore={!!list.hasNextPage} loading={list.isFetchingNextPage} onMore={() => void list.fetchNextPage()} />
    </>
  );
}
