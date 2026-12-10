import { motion } from "motion/react";
import type { CSSProperties } from "react";
import { Link } from "react-router";
import type { ProductCard as Card } from "@/api/types";
import { CompareToggle } from "@/components/catalog/CompareToggle";
import { Icon } from "@/components/primitives/Icon";
import { Skeleton } from "@/components/primitives/Skeleton";
import { ProductImage } from "@/components/product/ProductImage";
import { WishlistHeart } from "@/components/product/WishlistHeart";
import { formatMoney } from "@/lib/format";

export function ProductCardView({ product, index = 0, reveal = false, wide = false, heart = true, footer }: { product: Card; index?: number; reveal?: boolean; wide?: boolean; heart?: boolean; footer?: React.ReactNode }) {
  // A CSS animation, not a motion `initial`: the route-level AnimatePresence (initial={false}) switches every descendant motion `initial` off.
  const shouldReveal = reveal && index < 8;
  const rated = product.ratingCount > 0;
  const rating = product.ratingAvg.toFixed(1);
  const ratedLabel = rated ? `, rated ${rating} out of 5 from ${product.ratingCount} ${product.ratingCount === 1 ? "review" : "reviews"}` : "";
  return (
    <li className={`card${wide ? " card--wide" : ""}${shouldReveal ? " card--reveal" : ""}`} style={shouldReveal ? ({ "--i": index } as CSSProperties) : undefined}>
      <Link to={`/p/${product.slug}`} className="card__link" aria-label={`${product.name}, from ${formatMoney(product.fromPriceCents)}${ratedLabel}`}>
        <motion.div className="card__media" layoutId={`media-${product.slug}`} transition={{ duration: 0.32, ease: [0.22, 1, 0.36, 1] }}>
          <ProductImage src={product.image?.url} alt={product.image?.alt ?? product.name} kind={product.kind} name={product.name} width={800} height={1000} loading={index < 4 ? "eager" : "lazy"} fetchPriority={index === 0 ? "high" : undefined} />
          {!product.inStock ? <span className="card__flag">Sold out</span> : null}
        </motion.div>
        <div className="card__text">
          <h3 className="card__name clamp-2" title={product.name}>
            {product.name}
          </h3>
          <p className="card__tagline clamp-2">{product.tagline}</p>
          {rated ? (
            <p className="card__rating tabular" aria-hidden="true">
              <Icon name="starFill" size={16} />
              <span>{rating}</span>
              <span className="card__ratingcount">({product.ratingCount})</span>
            </p>
          ) : null}
          <p className="card__price tabular">
            <span className="card__from">From</span> {formatMoney(product.fromPriceCents)}
            {product.compareAtCents ? <s> {formatMoney(product.compareAtCents)}</s> : null}
          </p>
        </div>
      </Link>
      {heart ? <WishlistHeart productId={product.id} name={product.name} className="card__heart" /> : null}
      <CompareToggle product={product} className="card__compare" />
      {footer}
    </li>
  );
}

export function ProductCardSkeleton() {
  return (
    <li className="card" aria-hidden="true">
      <div className="card__media card__media--skeleton">
        <Skeleton width="100%" height="100%" />
      </div>
      <div className="card__text">
        <Skeleton width="60%" height={20} />
        <Skeleton width="90%" height={16} style={{ marginTop: 8 }} />
        <Skeleton width="30%" height={16} style={{ marginTop: 8 }} />
      </div>
    </li>
  );
}

/** `fill` is the number of items when they are all on screen: two or three cards widen to fill the row instead of leaving it short. */
export function ProductGrid({ children, fill }: { children: React.ReactNode; fill?: number }) {
  return <ul className={`grid${fill === 2 || fill === 3 ? ` grid--fill-${fill}` : ""}`}>{children}</ul>;
}
