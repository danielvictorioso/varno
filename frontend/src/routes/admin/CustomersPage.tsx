import { Link, useNavigate, useParams, useSearchParams } from "react-router";
import { useAdminCustomer, useAdminCustomers, type AdminCustomerRow } from "@/api/adminCare";
import { MasterDetail, useWide } from "@/components/admin/MasterDetail";
import { EmptyState, ErrorState, PageHead, RowSkeleton, ShowMore, StatusTag, scrollRegion } from "@/components/admin/parts";
import { Button } from "@/components/primitives/Button";
import { Skeleton } from "@/components/primitives/Skeleton";
import { countryName, formatDate, formatMoney } from "@/lib/format";
import { useDocumentTitle } from "@/lib/useDocumentTitle";
import { useUrlSearch } from "@/routes/admin/useUrlFilters";

function Row({ c, selected, onOpen }: { c: AdminCustomerRow; selected: boolean; onOpen: () => void }) {
  const [params] = useSearchParams();
  const qs = params.toString();
  return (
    <tr className={selected ? "adm-row--selected" : undefined} aria-selected={selected || undefined} onClick={onOpen}>
      <th scope="row" className="adm-cell-strong">
        <Link to={`/admin/customers/${c.id}${qs ? `?${qs}` : ""}`} className="adm-link" aria-current={selected ? "true" : undefined} onClick={(e) => e.stopPropagation()}>
          <span className="adm-cell-wrap">{c.displayName || c.email}</span>
        </Link>
        <span className="adm-sku adm-cell-wrap">{c.email}</span>
      </th>
      <td className="adm-nowrap adm-col-opt">{formatDate(c.createdAt)}</td>
      <td className="adm-num tabular">{c.ordersCount}</td>
      <td className="adm-num tabular">{formatMoney(c.totalSpentCents)}</td>
      <td className="adm-nowrap adm-col-opt">{c.lastOrderAt ? formatDate(c.lastOrderAt) : <span className="adm-muted">Never</span>}</td>
    </tr>
  );
}

function CustomerList({ selectedId }: { selectedId: string | undefined }) {
  const search = useUrlSearch();
  const list = useAdminCustomers(search.query);
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const rows = list.data?.pages.flatMap((p) => p.items) ?? [];
  const qs = params.toString();
  return (
    <>
      <PageHead title="Customers" lede="Read only. Accounts, addresses, orders and returns." />
      <div className="adm-toolbar">
        <input
          className="input adm-search"
          type="search"
          aria-label="Search customers by name or email"
          placeholder="Name or email"
          value={search.text}
          onChange={(e) => search.onChange(e.target.value)}
        />
      </div>
      {list.isPending ? <RowSkeleton rows={8} cols={5} /> : null}
      {list.isError && rows.length === 0 ? <ErrorState error={list.error} onRetry={() => void list.refetch()} /> : null}
      {list.isSuccess && rows.length === 0 ? (
        <EmptyState
          title={search.query ? "No customers match" : "No customers yet"}
          body={search.query ? "Try a different name or email." : "Customers appear here once they create an account."}
          action={
            search.query ? (
              <Button variant="secondary" size="sm" onClick={search.clear}>
                Clear search
              </Button>
            ) : undefined
          }
        />
      ) : null}
      {rows.length > 0 ? (
        <div className={`adm-table-wrap adm-table-wrap--sticky${list.isPlaceholderData ? " adm-dim" : ""}`} {...scrollRegion("Customers table")}>
          <table className="adm-table adm-table--dense adm-table--click">
            <thead>
              <tr>
                <th scope="col">Customer</th>
                <th scope="col" className="adm-col-opt">Joined</th>
                <th scope="col" className="adm-num">
                  Orders
                </th>
                <th scope="col" className="adm-num">
                  Spent
                </th>
                <th scope="col" className="adm-col-opt">Last order</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((c) => (
                <Row key={c.id} c={c} selected={c.id === selectedId} onOpen={() => void navigate(`/admin/customers/${c.id}${qs ? `?${qs}` : ""}`)} />
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
      <ShowMore shown={rows.length} hasMore={!!list.hasNextPage} loading={list.isFetchingNextPage} onMore={() => void list.fetchNextPage()} />
    </>
  );
}

export function CustomerDetail({ id, panel }: { id: string; panel: boolean }) {
  const q = useAdminCustomer(id);
  const [params] = useSearchParams();
  const qs = params.toString();
  const back = `/admin/customers${qs ? `?${qs}` : ""}`;
  useDocumentTitle(q.data ? q.data.customer.displayName || q.data.customer.email : "Customer");

  const head = (
    <div className="adm-panel__head">
      {panel ? (
        <Link to={back} className="adm-link">
          Close
        </Link>
      ) : (
        <nav className="adm-crumb" aria-label="Breadcrumb">
          <Link to={back} className="adm-link">
            Customers
          </Link>
          <span aria-hidden="true">/</span>
          <span aria-current="page">{q.data?.customer.displayName || "Customer"}</span>
        </nav>
      )}
    </div>
  );

  if (q.isPending)
    return (
      <div className="adm-load" role="status" aria-label="Loading customer">
        {head}
        <Skeleton height={28} width="60%" />
        <Skeleton height={120} />
        <Skeleton height={160} />
      </div>
    );
  if (q.isError || !q.data)
    return (
      <div>
        {head}
        <ErrorState error={q.error} onRetry={() => void q.refetch()} />
      </div>
    );
  const { customer, addresses, orders, returns } = q.data;
  return (
    <div className="adm-detail">
      {head}
      <header className="adm-detail__head">
        <h2 className="adm-title adm-title--sm">{customer.displayName || customer.email}</h2>
        <p className="adm-muted adm-cell-wrap">{customer.email}</p>
        {customer.deleted ? <p className="adm-muted">This account was deleted by the customer.</p> : null}
      </header>
      <dl className="adm-facts adm-facts--tight">
        <div>
          <dt>Joined</dt>
          <dd>{formatDate(customer.createdAt)}</dd>
        </div>
        <div>
          <dt>Orders</dt>
          <dd className="tabular">{customer.ordersCount}</dd>
        </div>
        <div>
          <dt>Spent</dt>
          <dd className="tabular">{formatMoney(customer.totalSpentCents)}</dd>
        </div>
      </dl>

      <section className="adm-detail__sec" aria-labelledby={`cd-addr-${id}`}>
        <h3 className="adm-h3" id={`cd-addr-${id}`}>
          Addresses
        </h3>
        {addresses.length === 0 ? (
          <p className="adm-muted">No saved addresses.</p>
        ) : (
          <ul className="adm-list">
            {addresses.map((a) => (
              <li key={a.id}>
                <address className="adm-address">
                  <span>
                    {a.fullName}
                    {a.isDefaultShipping ? <span className="adm-muted"> · Default</span> : null}
                    {a.label ? <span className="adm-muted"> · {a.label}</span> : null}
                  </span>
                  <span>{a.line1}</span>
                  {a.line2 ? <span>{a.line2}</span> : null}
                  <span>
                    {a.city}, {a.region} {a.postalCode}
                  </span>
                  <span>{countryName(a.country)}</span>
                </address>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="adm-detail__sec" aria-labelledby={`cd-ord-${id}`}>
        <h3 className="adm-h3" id={`cd-ord-${id}`}>
          Orders
        </h3>
        {orders.length === 0 ? (
          <p className="adm-muted">No orders yet.</p>
        ) : (
          <ul className="adm-list adm-list--rows">
            {orders.map((o) => (
              <li key={o.id}>
                <Link to={`/admin/orders/${o.id}`} className="adm-link tabular">
                  {o.number}
                </Link>
                <span className="adm-muted tabular">{formatDate(o.createdAt)}</span>
                <StatusTag status={o.status} />
                <span className="tabular adm-list__end">{formatMoney(o.totalCents)}</span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="adm-detail__sec" aria-labelledby={`cd-ret-${id}`}>
        <h3 className="adm-h3" id={`cd-ret-${id}`}>
          Returns
        </h3>
        {returns.length === 0 ? (
          <p className="adm-muted">No returns.</p>
        ) : (
          <ul className="adm-list adm-list--rows">
            {returns.map((r) => (
              <li key={r.id}>
                <Link to={`/admin/returns/${r.id}`} className="adm-link tabular">
                  {r.number}
                </Link>
                <span className="adm-muted tabular">Order {r.orderNumber}</span>
                <StatusTag status={r.status} />
                <span className="tabular adm-list__end">{formatMoney(r.refundCents)}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

export function CustomersPage() {
  useDocumentTitle("Admin customers");
  const { id } = useParams();
  const wide = useWide();
  return <MasterDetail list={<CustomerList selectedId={id} />} detail={id ? <CustomerDetail id={id} panel={wide} /> : null} detailLabel="Customer detail" />;
}
