import { useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router";
import { useCompare } from "@/api/hooks";
import { ApiError } from "@/api/errors";
import type { ProductDetail } from "@/api/types";
import { Button } from "@/components/primitives/Button";
import { Skeleton } from "@/components/primitives/Skeleton";
import { useToast } from "@/components/primitives/Toast";
import { ProductImage } from "@/components/product/ProductImage";
import { useCartUi } from "@/features/cart/CartUi";
import { useCartActions } from "@/features/cart/useCart";
import { COMPARE_MAX, compareStore } from "@/features/catalog/compareStore";
import { buildCompareRows } from "@/lib/catalogSpecs";
import { formatMoney } from "@/lib/format";
import { scrollRegion } from "@/lib/scrollRegion";
import { useDocumentTitle } from "@/lib/useDocumentTitle";

export function parseSlugs(p: string | null): string[] {
  return [...new Set((p ?? "").split(",").map((s) => s.trim()).filter(Boolean))].slice(0, COMPARE_MAX);
}

function AddToCart({ product }: { product: ProductDetail }) {
  const { add } = useCartActions();
  const { openDrawer } = useCartUi();
  const toast = useToast();
  const variant = product.variants.find((v) => v.isActive && v.available > 0);
  return (
    <Button
      variant="secondary"
      size="sm"
      className="cmp__add"
      disabled={!variant}
      loading={add.isPending}
      onClick={() => {
        if (!variant) return;
        add.mutate(
          { variantId: variant.id, quantity: 1 },
          {
            onSuccess: () => {
              toast.show(`${product.name} added to your cart.`, "success");
              openDrawer();
            },
            onError: (e) => toast.show(e instanceof ApiError ? (e.detail ?? e.title) : "Couldn't add to cart.", "error"),
          },
        );
      }}
    >
      {variant ? "Add to cart" : "Sold out"}
    </Button>
  );
}

export function CompareTable({ products, onRemove }: { products: ProductDetail[]; onRemove: (slug: string) => void }) {
  const [onlyDiff, setOnlyDiff] = useState(false);
  const rows = useMemo(() => {
    const all = [
      { key: "$price", label: "From price", values: products.map((p) => formatMoney(p.fromPriceCents)), differs: new Set(products.map((p) => p.fromPriceCents)).size > 1 },
      ...buildCompareRows(products),
      { key: "$stock", label: "Availability", values: products.map((p) => (p.inStock ? "In stock" : "Sold out")), differs: new Set(products.map((p) => p.inStock)).size > 1 },
    ];
    return onlyDiff ? all.filter((r) => r.differs) : all;
  }, [products, onlyDiff]);
  const id = "cmp-diff";
  const n = products.length;
  return (
    <>
      <div className="cmp__bar">
        <button type="button" role="switch" aria-checked={onlyDiff} aria-labelledby={`${id}-l`} className="cmp-switch" onClick={() => setOnlyDiff((v) => !v)}>
          <span className="cmp-switch__thumb" />
        </button>
        <span id={`${id}-l`} className="cmp__bar-label">
          Show only differences
        </span>
      </div>
      <div className="cmp" style={{ "--n": n } as React.CSSProperties}>
        <div className="cmp__scroll" {...scrollRegion("Comparison table")}>
          <div className="cmp__table" role="table" aria-label="Product comparison">
            <div className="cmp__head" role="row">
              <div className="cmp__corner" role="columnheader" aria-label="Specification" />
              {products.map((p) => (
                <div key={p.slug} className="cmp__prod" role="columnheader">
                  <Link to={`/p/${p.slug}`} className="cmp__media" tabIndex={-1} aria-hidden="true">
                    <ProductImage src={p.image?.url} alt="" kind={p.kind} name={p.name} width={400} height={500} loading="eager" />
                  </Link>
                  <Link to={`/p/${p.slug}`} className="cmp__name clamp-2" title={p.name}>
                    {p.name}
                  </Link>
                  <p className="cmp__price tabular">From {formatMoney(p.fromPriceCents)}</p>
                  <div className="cmp__actions">
                    <AddToCart product={p} />
                    <Button variant="quiet" size="sm" aria-label={`Remove ${p.name} from comparison`} onClick={() => onRemove(p.slug)}>
                      Remove
                    </Button>
                  </div>
                </div>
              ))}
            </div>
            <div role="rowgroup">
              {rows.map((r) => (
                <div key={r.key} className={`cmp__row${r.differs ? " cmp__row--diff" : ""}`} role="row">
                  <div className="cmp__label" role="rowheader">
                    {r.label}
                  </div>
                  {r.values.map((v, i) => (
                    <div key={products[i]?.slug} className="cmp__cell tabular" role="cell">
                      {v}
                    </div>
                  ))}
                </div>
              ))}
            </div>
          </div>
        </div>
        {rows.length === 0 ? <p className="cmp__same">These products have identical specifications.</p> : null}
      </div>
    </>
  );
}

export function ComparePage() {
  useDocumentTitle("Compare");
  const [params, setParams] = useSearchParams();
  const slugs = parseSlugs(params.get("p"));
  const q = useCompare(slugs);

  const remove = (slug: string) => {
    compareStore.remove(slug);
    const next = slugs.filter((s) => s !== slug);
    setParams(next.length ? { p: next.join(",") } : {}, { replace: true });
  };

  let body;
  if (slugs.length < 2) {
    body = (
      <div className="state">
        <h2>Pick two or three pieces to compare</h2>
        <p>Use the Compare button on a product to add it, then open the comparison from the tray.</p>
        <Link to="/c/watches" className="btn btn--secondary">
          <span className="btn__label">Shop watches</span>
        </Link>
      </div>
    );
  } else if (q.isError) {
    const bad = q.error instanceof ApiError && q.error.status >= 400 && q.error.status < 500;
    body = (
      <div className="state" role="alert">
        <h2>{bad ? "We couldn't compare these" : "Couldn't load the comparison"}</h2>
        <p>{bad ? "One of the products may have been retired, or the link is off." : q.error.message}</p>
        {bad ? (
          <Link to="/c/watches" className="btn btn--secondary">
            <span className="btn__label">Shop watches</span>
          </Link>
        ) : (
          <Button variant="secondary" loading={q.isFetching} onClick={() => void q.refetch()}>
            Try again
          </Button>
        )}
      </div>
    );
  } else if (q.isPending) {
    body = (
      <div className="cmp-skel" aria-busy="true">
        {slugs.map((s) => (
          <div key={s}>
            <Skeleton width="100%" height={240} />
            <Skeleton width="70%" height={20} style={{ marginTop: 12 }} />
          </div>
        ))}
      </div>
    );
  } else {
    body = <CompareTable products={q.data} onRemove={remove} />;
  }

  return (
    <div className="container page cmp-page">
      <h1 className="page__title">Compare</h1>
      {body}
    </div>
  );
}
