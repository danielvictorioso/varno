import { useMemo, useState, useEffect, type ReactNode } from "react";
import { Link, useSearchParams } from "react-router";
import { useCategories, useProducts, useProductSearch } from "@/api/hooks";
import type { ListingFilters, SortKey } from "@/api/types";
import { Button } from "@/components/primitives/Button";
import { Icon } from "@/components/primitives/Icon";
import { Sheet } from "@/components/primitives/Overlay";
import { FilterChips } from "@/components/search/FilterChips";
import { FilterControls, type FilterPatch } from "@/components/search/FilterControls";
import { ProductCardSkeleton, ProductCardView, ProductGrid } from "@/components/product/ProductCard";
import { formatMoney } from "@/lib/format";
import { ApiError } from "@/api/errors";
import type { Facets } from "@/api/types";
import { activeFilterCount, clearedFilters, filterChips, parseListing, priceRangeInvalid, SORTS, toSearchParams } from "@/lib/listingParams";
import { useMediaQuery } from "@/lib/useMediaQuery";

function SortSelect({ filters, onChange }: { filters: ListingFilters; onChange: (s: SortKey | null) => void }) {
  const hasQ = filters.q !== "";
  const value = filters.sort ?? (hasQ ? "" : "featured");
  return (
    <label className="sort">
      <span className="sort__label">Sort</span>
      <select
        className="input select sort__select"
        value={value}
        onChange={(e) => {
          const v = e.target.value;
          onChange(v === "" || (v === "featured" && !hasQ) ? null : (v as SortKey));
        }}
      >
        {hasQ ? <option value="">Best match</option> : null}
        {SORTS.map((s) => (
          <option key={s.value} value={s.value}>
            {s.label}
          </option>
        ))}
      </select>
    </label>
  );
}

/** The API's own field messages ("q: ...") joined into one sentence; a generic line when it sent none. */
function fieldProblem(err: ApiError): string {
  const msgs = [...new Set(err.errors.map((e) => err.fieldMessage(e.field) ?? e.message))];
  return msgs.length > 0 ? msgs.join(" ") : "One of the filters isn't valid. Clear the filters and try again.";
}

function EmptyState({ filters, onClear }: { filters: ListingFilters; onClear: () => void }) {
  const featured = useProducts(undefined, 3);
  const items = featured.data?.pages[0]?.items ?? [];
  const filtered = activeFilterCount(filters) > 0;
  return (
    <div className="listing__empty">
      <div className="state">
        <h2>{filters.q ? `Nothing matched “${filters.q}”` : "Nothing matches these filters"}</h2>
        <p>{filtered ? "Try removing a filter or two, or widen the price range." : "Check the spelling, or try a broader word such as steel or leather."}</p>
        {filtered ? (
          <Button variant="secondary" onClick={onClear}>
            Clear filters
          </Button>
        ) : (
          <Link to="/c/watches" className="btn btn--secondary">
            <span className="btn__label">Shop watches</span>
          </Link>
        )}
      </div>
      {items.length > 0 ? (
        <>
          <h3 className="listing__emptyhead">Featured instead</h3>
          <ProductGrid>
            {items.map((p, i) => (
              <ProductCardView key={p.id} product={p} index={i} />
            ))}
          </ProductGrid>
        </>
      ) : null}
    </div>
  );
}

/** The one listing used by /search and every category page; the URL is the source of truth. */
export function Listing({ lockedCategory, title }: { lockedCategory?: string; title: (filters: ListingFilters) => ReactNode }) {
  const [sp, setSp] = useSearchParams();
  const filters = useMemo(() => parseListing(sp, lockedCategory), [sp, lockedCategory]);
  const categories = useCategories();
  const rangeInvalid = priceRangeInvalid(filters);
  const q = useProductSearch(filters, undefined, !rangeInvalid);
  const wide = useMediaQuery("(min-width: 1280px)");
  const [sheet, setSheet] = useState(false);
  const [firstPaint, setFirstPaint] = useState(true);
  useEffect(() => {
    if (q.isSuccess && !q.isPlaceholderData) {
      const t = window.setTimeout(() => setFirstPaint(false), 800);
      return () => window.clearTimeout(t);
    }
  }, [q.isSuccess, q.isPlaceholderData]);
  const [prevWide, setPrevWide] = useState(wide);
  if (prevWide !== wide) {
    setPrevWide(wide);
    setSheet(false);
  }

  const update = (patch: FilterPatch) => {
    const next = { ...filters, ...patch };
    // A new query is a new navigation step; filter and sort changes replace it.
    setSp(toSearchParams(next, lockedCategory), { replace: true });
  };
  const clear = () => setSp(toSearchParams(clearedFilters(filters), lockedCategory), { replace: true });

  const first = q.data?.pages[0];
  // Facets keep their last values while a refetch is failing or a range is being fixed.
  const [keptFacets, setKeptFacets] = useState<Facets | undefined>(undefined);
  if (first?.facets && first.facets !== keptFacets) setKeptFacets(first.facets);
  const facets = first?.facets ?? keptFacets;
  const total = first?.total;
  const items = q.data?.pages.flatMap((p) => p.items) ?? [];
  const count = activeFilterCount(filters, lockedCategory);
  const chips = filterChips(filters, {
    lockedCategory,
    categoryName: (slug) => categories.data?.find((c) => c.slug === slug)?.name,
    money: formatMoney,
  });
  const stale = q.isPlaceholderData;

  const controls = (
    <FilterControls filters={filters} facets={facets} categories={categories.data ?? []} lockedCategory={lockedCategory} onChange={update} />
  );

  return (
    <div className="container page listing">
      <header className="listing__head">
        <h1 className="page__title listing__title">{title(filters)}</h1>
        <p className="listing__count tabular" aria-live="polite">
          {total === undefined ? " " : `${total} ${total === 1 ? "result" : "results"}`}
        </p>
        <div className="listing__tools">
          {wide ? null : (
            <button type="button" className="btn btn--secondary listing__filterbtn" aria-haspopup="dialog" onClick={() => setSheet(true)}>
              <Icon name="filter" size={20} />
              <span className="btn__label">Filters</span>
              {count > 0 ? (
                <span className="listing__dot tabular" aria-label={`${count} active`}>
                  {count}
                </span>
              ) : null}
            </button>
          )}
          <SortSelect filters={filters} onChange={(sort) => update({ sort })} />
        </div>
      </header>
      <div className="listing__body">
        {wide ? (
          <aside className="listing__rail" aria-label="Filters">
            {controls}
          </aside>
        ) : null}
        <section className="listing__main" aria-busy={q.isFetching || undefined} aria-label="Results">
          <h2 className="sr-only">Products</h2>
          <FilterChips
            chips={chips}
            onRemove={(c) => update(c.remove)}
            onClear={clear}
          />
          {rangeInvalid ? (
            <div className="state" role="status">
              <h2>Check the price range</h2>
              <p>The minimum is above the maximum. Change one of them to see results.</p>
            </div>
          ) : q.isPending ? (
            <ProductGrid>
              {Array.from({ length: 8 }, (_, i) => (
                <ProductCardSkeleton key={i} />
              ))}
            </ProductGrid>
          ) : q.isError && !q.data ? (
            <div className="state" role="alert">
              <h2>{q.error instanceof ApiError ? q.error.title : "Something went wrong"}</h2>
              <p>{q.error instanceof ApiError && q.error.status === 400 ? fieldProblem(q.error) : q.error.message}</p>
              {q.error instanceof ApiError && q.error.status >= 400 && q.error.status < 500 ? (
                <Button variant="secondary" onClick={clear}>
                  Clear filters
                </Button>
              ) : (
                <Button variant="secondary" onClick={() => void q.refetch()}>
                  Retry
                </Button>
              )}
            </div>
          ) : items.length === 0 ? (
            <EmptyState filters={filters} onClear={clear} />
          ) : (
            <div className={`listing__results${stale ? " listing__results--stale" : ""}`}>
              <ProductGrid fill={q.hasNextPage ? undefined : items.length}>
                {items.map((p, i) => (
                  <ProductCardView key={p.id} product={p} index={i} reveal={firstPaint} />
                ))}
              </ProductGrid>
              <div className="more">
                <p className="more__note tabular">
                  Showing {items.length} of {total ?? items.length}
                </p>
                {q.isFetchNextPageError ? (
                  <p className="field__error" role="alert">
                    <Icon name="alert" size={16} />
                    <span>Couldn&rsquo;t load more.</span>
                  </p>
                ) : null}
                {q.hasNextPage ? (
                  <Button variant="secondary" loading={q.isFetchingNextPage} onClick={() => void q.fetchNextPage()}>
                    {q.isFetchNextPageError ? "Retry" : "Show more"}
                  </Button>
                ) : null}
              </div>
            </div>
          )}
        </section>
      </div>
      <Sheet open={sheet && !wide} onClose={() => setSheet(false)} label="Filters">
        <div className="sheet">
          <h2 className="sheet__title">Filters</h2>
          <div className="sheet__body">{controls}</div>
          <div className="sheet__foot">
            {count > 0 ? (
              <Button variant="quiet" onClick={clear}>
                Clear all
              </Button>
            ) : (
              <span />
            )}
            <Button variant="primary" onClick={() => setSheet(false)}>
              {total === undefined ? "Show results" : total === 0 ? "No results" : `Show ${total} ${total === 1 ? "result" : "results"}`}
            </Button>
          </div>
        </div>
      </Sheet>
    </div>
  );
}
