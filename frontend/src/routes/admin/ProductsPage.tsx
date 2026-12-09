import { ProductImage } from "@/components/product/ProductImage";
import { Link } from "react-router";
import { useAdminProducts, type AdminProductRow } from "@/api/admin";
import { GuardedLink } from "@/components/admin/guard";
import { EmptyState, ErrorState, FilterTabs, PageHead, RowSkeleton, ShowMore, StatusTag, scrollRegion } from "@/components/admin/parts";
import { Button } from "@/components/primitives/Button";
import { formatMoney } from "@/lib/format";
import { useDocumentTitle } from "@/lib/useDocumentTitle";
import { useUrlEnum, useUrlSearch } from "@/routes/admin/useUrlFilters";

const STATUSES = ["", "active", "draft", "archived"] as const;
type StatusTab = (typeof STATUSES)[number];
const TABS: { value: StatusTab; label: string }[] = [
  { value: "", label: "All" },
  { value: "active", label: "Active" },
  { value: "draft", label: "Draft" },
  { value: "archived", label: "Archived" },
];

function Row({ p }: { p: AdminProductRow }) {
  return (
    <tr>
      <td className="adm-thumb-col">
        <ProductImage className="adm-thumb" src={p.image?.url} alt="" kind={p.kind} width={40} height={50} loading="lazy" />
      </td>
      <th scope="row" className="adm-cell-strong">
        <Link to={`/admin/products/${p.id}`} className="adm-link">
          {p.name}
        </Link>
        <span className="adm-sku">{p.slug}</span>
      </th>
      <td>
        <StatusTag status={p.status} />
      </td>
      <td className="adm-num tabular">{p.variantCount}</td>
      <td className="adm-num tabular">{p.stockTotal}</td>
      <td className="adm-num tabular">{formatMoney(p.fromPriceCents)}</td>
    </tr>
  );
}

export function ProductsPage() {
  useDocumentTitle("Admin products");
  const search = useUrlSearch();
  const [status, setStatus] = useUrlEnum<StatusTab>("status", STATUSES, "");
  const list = useAdminProducts(search.query, status);
  const rows = list.data?.pages.flatMap((p) => p.items) ?? [];
  const filtered = Boolean(search.query || status);

  return (
    <>
      <PageHead title="Products">
        <GuardedLink to="/admin/products/new" className="btn btn--primary">
          <span className="btn__label">New product</span>
        </GuardedLink>
      </PageHead>
      <div className="adm-toolbar">
        <input
          className="input adm-search"
          type="search"
          aria-label="Search products by name"
          placeholder="Search products"
          value={search.text}
          onChange={(e) => search.onChange(e.target.value)}
        />
        <FilterTabs label="Filter by status" value={status} options={TABS} onChange={setStatus} />
      </div>

      {list.isPending ? <RowSkeleton rows={8} cols={5} /> : null}
      {list.isError && rows.length === 0 ? <ErrorState error={list.error} onRetry={() => void list.refetch()} /> : null}
      {list.isSuccess && rows.length === 0 ? (
        filtered ? (
          <EmptyState
            title="No products match"
            body="Try a different search or status."
            action={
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
            }
          />
        ) : (
          <EmptyState
            title="No products yet"
            body="Create the first product to start selling."
            action={
              <GuardedLink to="/admin/products/new" className="btn btn--primary btn--sm">
                <span className="btn__label">New product</span>
              </GuardedLink>
            }
          />
        )
      ) : null}
      {rows.length > 0 ? (
        <div className={`adm-table-wrap${list.isPlaceholderData ? " adm-dim" : ""}`} {...scrollRegion("Products table")}>
          <table className="adm-table">
            <thead>
              <tr>
                <th scope="col" className="adm-thumb-col">
                  <span className="sr-only">Image</span>
                </th>
                <th scope="col">Name</th>
                <th scope="col">Status</th>
                <th scope="col" className="adm-num">
                  Variants
                </th>
                <th scope="col" className="adm-num">
                  Stock
                </th>
                <th scope="col" className="adm-num">
                  From
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((p) => (
                <Row key={p.id} p={p} />
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
      <ShowMore shown={rows.length} hasMore={!!list.hasNextPage} loading={list.isFetchingNextPage} onMore={() => void list.fetchNextPage()} />
    </>
  );
}
