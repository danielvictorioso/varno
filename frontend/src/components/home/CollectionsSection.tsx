import { Link } from "react-router";
import { useCollections, useProductSearch } from "@/api/hooks";
import type { ListingFilters } from "@/api/types";
import { CollectionRow, CollectionRowSkeleton } from "@/components/catalog/CollectionRow";
import { ProductRail } from "@/components/catalog/ProductRail";
import { Button } from "@/components/primitives/Button";

const NEWEST: ListingFilters = { q: "", category: "", priceMin: null, priceMax: null, material: [], caseSize: [], inStock: false, sort: "newest" };

/** Two collection rows from the index. Hidden when there are none; a failure keeps a retry in place. */
export function CollectionsSection() {
  const q = useCollections();
  if (q.isSuccess && q.data.length === 0) return null;
  return (
    <section className="container home-collections" aria-labelledby="home-collections-h">
      <div className="collection__head">
        <h2 className="collection__title" id="home-collections-h">
          Collections
        </h2>
        <div className="collection__side">
          <Link to="/collections" className="collection__all">
            All collections
          </Link>
        </div>
      </div>
      {q.isError ? (
        <div className="collection__error" role="alert">
          <p>Couldn&rsquo;t load the collections.</p>
          <Button variant="secondary" size="sm" loading={q.isFetching} onClick={() => void q.refetch()}>
            Retry
          </Button>
        </div>
      ) : (
        <ul className="crows crows--home">
          {q.isPending
            ? [0, 1].map((i) => <CollectionRowSkeleton key={i} />)
            : q.data.slice(0, 2).map((c, i) => <CollectionRow key={c.slug} collection={c} index={i} />)}
        </ul>
      )}
    </section>
  );
}

export function NewInRail() {
  const q = useProductSearch(NEWEST, 8);
  if (q.isError) return null;
  return (
    <div className="container home-newin">
      <ProductRail title="New in" products={q.isPending ? undefined : (q.data?.pages[0]?.items ?? [])} href="/search?sort=newest" hrefLabel="See all" />
    </div>
  );
}
