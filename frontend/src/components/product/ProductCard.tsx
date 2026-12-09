import { motion } from "motion/react";
import { Link } from "react-router";
import type { ProductCard as Card } from "@/api/types";
import { Skeleton } from "@/components/primitives/Skeleton";
import { formatMoney } from "@/lib/format";

export function ProductCardView({ product, index = 0, reveal = false, wide = false }: { product: Card; index?: number; reveal?: boolean; wide?: boolean }) {
  const shouldReveal = reveal && index < 8;
  return (
    <motion.li
      className={`card${wide ? " card--wide" : ""}`}
      initial={shouldReveal ? { opacity: 0, y: 16 } : false}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.42, ease: [0.22, 1, 0.36, 1], delay: shouldReveal ? index * 0.04 : 0 }}
    >
      <Link to={`/p/${product.slug}`} className="card__link" aria-label={`${product.name}, from ${formatMoney(product.fromPriceCents)}`}>
        <motion.div className="card__media" layoutId={`media-${product.slug}`} transition={{ duration: 0.32, ease: [0.22, 1, 0.36, 1] }}>
          <img src={product.image.url} alt={product.image.alt} width={800} height={1000} loading={index < 4 ? "eager" : "lazy"} />
          {!product.inStock ? <span className="card__flag">Sold out</span> : null}
        </motion.div>
        <div className="card__text">
          <h3 className="card__name clamp-2" title={product.name}>
            {product.name}
          </h3>
          <p className="card__tagline clamp-2">{product.tagline}</p>
          <p className="card__price tabular">
            <span className="card__from">From</span> {formatMoney(product.fromPriceCents)}
            {product.compareAtCents ? <s> {formatMoney(product.compareAtCents)}</s> : null}
          </p>
        </div>
      </Link>
    </motion.li>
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
