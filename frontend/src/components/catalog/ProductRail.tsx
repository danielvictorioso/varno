import type { ReactNode } from "react";
import { Link } from "react-router";
import type { ProductCard } from "@/api/types";
import { Rail } from "@/components/primitives/Rail";
import { ProductCardSkeleton, ProductCardView } from "@/components/product/ProductCard";

/** A titled horizontal row of product cards. `products` undefined shows skeletons; an empty list renders nothing. */
export function ProductRail({ title, products, href, hrefLabel, className }: { title: string; products: ProductCard[] | undefined; href?: string; hrefLabel?: string; className?: string }) {
  if (products && products.length === 0) return null;
  const head = (controls: ReactNode) => (
    <div className="collection__head">
      <h2 className="collection__title">{title}</h2>
      <div className="collection__side">
        {href ? (
          <Link to={href} className="collection__all">
            {hrefLabel ?? "See all"}
          </Link>
        ) : null}
        {controls}
      </div>
    </div>
  );
  return (
    <section className={`collection prail${className ? ` ${className}` : ""}`} aria-label={title}>
      <Rail label={title} head={head}>
        {products ? products.map((p, i) => <ProductCardView key={p.id} product={p} index={i} />) : Array.from({ length: 4 }, (_, i) => <ProductCardSkeleton key={i} />)}
      </Rail>
    </section>
  );
}
