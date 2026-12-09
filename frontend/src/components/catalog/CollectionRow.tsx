import { Link } from "react-router";
import type { CollectionCard } from "@/api/types";
import { Skeleton } from "@/components/primitives/Skeleton";
import { ProductImage } from "@/components/product/ProductImage";

/** One large index row: the still on 7 columns, the text on 5, alternating sides at 1280. No card chrome. */
export function CollectionRow({ collection, index, eager = false }: { collection: CollectionCard; index: number; eager?: boolean }) {
  const n = collection.productCount;
  return (
    <li className={`crow${index % 2 === 1 ? " crow--flip" : ""}`}>
      <Link to={`/collections/${collection.slug}`} className="crow__media" tabIndex={-1} aria-hidden="true">
        <ProductImage src={collection.heroImage?.url} alt="" kind="watch" name={collection.title} width={1120} height={700} loading={eager ? "eager" : "lazy"} />
      </Link>
      <div className="crow__text">
        <h2 className="crow__title">
          <Link to={`/collections/${collection.slug}`}>{collection.title}</Link>
        </h2>
        <p className="crow__dek">{collection.dek}</p>
        <p className="crow__count tabular">
          {n} {n === 1 ? "product" : "products"}
        </p>
        <Link to={`/collections/${collection.slug}`} className="btn btn--secondary crow__cta" aria-label={`Explore ${collection.title}`}>
          <span className="btn__label">Explore</span>
        </Link>
      </div>
    </li>
  );
}

export function CollectionRowSkeleton() {
  return (
    <li className="crow crow--skeleton" aria-hidden="true">
      <div className="crow__media"><Skeleton width="100%" height="100%" /></div>
      <div className="crow__text">
        <Skeleton width="60%" height={36} />
        <Skeleton width="90%" height={16} />
        <Skeleton width="30%" height={16} />
      </div>
    </li>
  );
}
