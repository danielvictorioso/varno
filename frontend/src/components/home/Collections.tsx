import { Link } from "react-router";
import { useProductSearch } from "@/api/hooks";
import type { ListingFilters } from "@/api/types";
import { Button } from "@/components/primitives/Button";
import { ProductCardSkeleton, ProductCardView } from "@/components/product/ProductCard";
import { toSearchParams } from "@/lib/listingParams";

const base: ListingFilters = { q: "", category: "", priceMin: null, priceMax: null, material: [], caseSize: [], inStock: false, sort: null };

const ROWS: { key: string; title: string; copy: string; filters: ListingFilters }[] = [
  {
    key: "steel",
    title: "Steel, worn daily",
    copy: "Brushed flanks, polished bezels, and nothing precious about them.",
    filters: { ...base, category: "watches", material: ["Steel"] },
  },
  {
    key: "titanium",
    title: "Titanium",
    copy: "The same cases, noticeably lighter on the wrist.",
    filters: { ...base, category: "watches", material: ["Titanium"] },
  },
  {
    key: "straps",
    title: "Straps and bracelets",
    copy: "Change the character of a watch in about a minute.",
    filters: { ...base, category: "straps" },
  },
];

function Row({ row }: { row: (typeof ROWS)[number] }) {
  const q = useProductSearch(row.filters, 8);
  const items = q.data?.pages[0]?.items ?? [];
  const total = q.data?.pages[0]?.total;
  const href = `/search?${toSearchParams(row.filters).toString()}`;
  if (q.isSuccess && items.length === 0) return null;
  return (
    <section className="collection" aria-labelledby={`col-${row.key}`}>
      <div className="collection__head">
        <div>
          <h2 className="collection__title" id={`col-${row.key}`}>
            {row.title}
          </h2>
          <p className="collection__copy">{row.copy}</p>
        </div>
        <Link to={href} className="collection__all">
          {total !== undefined ? `See all ${total}` : "See all"}
        </Link>
      </div>
      {q.isError ? (
        <div className="collection__error" role="alert">
          <p>Couldn&rsquo;t load this row.</p>
          <Button variant="secondary" size="sm" loading={q.isFetching} onClick={() => void q.refetch()}>
            Retry
          </Button>
        </div>
      ) : (
      <ul className="collection__row">
        {q.isPending
          ? Array.from({ length: 4 }, (_, i) => <ProductCardSkeleton key={i} />)
          : items.map((p, i) => <ProductCardView key={p.id} product={p} index={i} />)}
      </ul>
      )}
    </section>
  );
}

export function Collections() {
  return (
    <div className="container collections">
      {ROWS.map((r) => (
        <Row key={r.key} row={r} />
      ))}
    </div>
  );
}
