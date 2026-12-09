import { useEffect, useState } from "react";
import { Link } from "react-router";
import { useProducts } from "@/api/hooks";
import { ProductCardSkeleton, ProductCardView, ProductGrid } from "@/components/product/ProductCard";
import { Button } from "@/components/primitives/Button";

export function ProductListing({ category, limit, featuredWide = false }: { category?: string; limit?: number; featuredWide?: boolean }) {
  const q = useProducts(category, limit);
  const [firstPaint, setFirstPaint] = useState(true);
  useEffect(() => {
    if (q.isSuccess) {
      const t = window.setTimeout(() => setFirstPaint(false), 800);
      return () => window.clearTimeout(t);
    }
  }, [q.isSuccess]);
  if (q.isPending)
    return (
      <ProductGrid>
        {Array.from({ length: 8 }, (_, i) => (
          <ProductCardSkeleton key={i} />
        ))}
      </ProductGrid>
    );
  if (q.isError)
    return (
      <div className="state" role="alert">
        <h2>{"title" in q.error ? String((q.error as { title: string }).title) : "Something went wrong"}</h2>
        <p>{q.error.message}</p>
        <Button variant="secondary" onClick={() => void q.refetch()}>
          Try again
        </Button>
      </div>
    );
  const items = q.data.pages.flatMap((p) => p.items);
  if (items.length === 0)
    return (
      <div className="state">
        <h2>Nothing in this category yet</h2>
        <p>New pieces land regularly. Meanwhile, the watches are all in stock to browse.</p>
        <Link to="/c/watches" className="btn btn--secondary">
          <span className="btn__label">Shop all watches</span>
        </Link>
      </div>
    );
  return (
    <>
      <ProductGrid>
        {items.map((p, i) => (
          <ProductCardView key={p.id} product={p} index={i} reveal={firstPaint} wide={featuredWide && i === 0} />
        ))}
      </ProductGrid>
      {q.hasNextPage ? (
        <div className="more">
          <Button variant="secondary" loading={q.isFetchingNextPage} onClick={() => void q.fetchNextPage()}>
            Show more
          </Button>
        </div>
      ) : null}
    </>
  );
}
