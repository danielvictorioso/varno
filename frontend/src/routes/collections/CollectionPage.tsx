import { Link, useParams } from "react-router";
import { useCollection, useCollections } from "@/api/hooks";
import { ApiError } from "@/api/errors";
import type { CollectionCard } from "@/api/types";
import { Button } from "@/components/primitives/Button";
import { Rail } from "@/components/primitives/Rail";
import { Skeleton } from "@/components/primitives/Skeleton";
import { ProductImage } from "@/components/product/ProductImage";
import { ProductCardSkeleton, ProductCardView, ProductGrid } from "@/components/product/ProductCard";
import { useDocumentTitle } from "@/lib/useDocumentTitle";
import type { ReactNode } from "react";

function MoreCollections({ current }: { current: string }) {
  const q = useCollections();
  const others = (q.data ?? []).filter((c) => c.slug !== current);
  if (q.isSuccess && others.length === 0) return null;
  const head = (controls: ReactNode) => (
    <div className="collection__head">
      <h2 className="collection__title">More collections</h2>
      <div className="collection__side">
        <Link to="/collections" className="collection__all">
          All collections
        </Link>
        {controls}
      </div>
    </div>
  );
  return (
    <section className="collection" aria-label="More collections">
      <Rail label="More collections" head={head}>
        {q.isPending ? Array.from({ length: 3 }, (_, i) => <ProductCardSkeleton key={i} />) : others.map((c) => <CollectionCardItem key={c.slug} c={c} />)}
      </Rail>
    </section>
  );
}

function CollectionCardItem({ c }: { c: CollectionCard }) {
  return (
    <li className="card">
      <Link to={`/collections/${c.slug}`} className="card__link">
        <div className="card__media">
          <ProductImage src={c.heroImage?.url} alt="" kind="watch" name={c.title} width={800} height={1000} loading="lazy" />
        </div>
        <div className="card__text">
          <h3 className="card__name clamp-2">{c.title}</h3>
          <p className="card__tagline clamp-2">{c.dek}</p>
          <p className="card__price tabular">
            {c.productCount} {c.productCount === 1 ? "product" : "products"}
          </p>
        </div>
      </Link>
    </li>
  );
}

export function CollectionNotFound() {
  return (
    <div className="container page">
      <div className="state">
        <h1 className="page__title">We couldn&rsquo;t find that collection</h1>
        <p>It may have been unpublished, or the link is off.</p>
        <Link to="/collections" className="btn btn--primary">
          <span className="btn__label">All collections</span>
        </Link>
      </div>
    </div>
  );
}

export function CollectionPage() {
  const { slug = "" } = useParams();
  const q = useCollection(slug);
  useDocumentTitle(q.data?.title);
  if (q.isError) {
    if (q.error instanceof ApiError && q.error.status === 404) return <CollectionNotFound />;
    return (
      <div className="container page">
        <div className="state" role="alert">
          <h1 className="page__title">{q.error instanceof ApiError ? q.error.title : "Something went wrong"}</h1>
          <p>{q.error.message}</p>
          <Button variant="secondary" loading={q.isFetching} onClick={() => void q.refetch()}>
            Try again
          </Button>
        </div>
      </div>
    );
  }
  if (q.isPending)
    return (
      <div className="container cpage" aria-busy="true">
        <div className="cpage__hero">
          <div className="cpage__media">
            <Skeleton width="100%" height="100%" />
          </div>
          <div className="cpage__intro">
            <Skeleton width="70%" height={48} />
            <Skeleton width="90%" height={20} style={{ marginTop: 16 }} />
          </div>
        </div>
      </div>
    );
  const c = q.data;
  return (
    <div className="container cpage">
      <nav className="crumbs" aria-label="Breadcrumb">
        <Link to="/">Home</Link>
        <span aria-hidden="true">/</span>
        <Link to="/collections">Collections</Link>
      </nav>
      <header className="cpage__hero">
        <div className="cpage__media">
          <ProductImage src={c.heroImage?.url} alt={c.heroImage?.alt ?? c.title} kind="watch" name={c.title} width={1120} height={700} loading="eager" fetchPriority="high" />
        </div>
        <div className="cpage__intro">
          <h1 className="cpage__title">{c.title}</h1>
          <p className="cpage__dek">{c.dek}</p>
        </div>
      </header>
      {c.story.length > 0 ? (
        <div className="cpage__story">
          {c.story.map((p, i) => (
            <p key={i}>{p}</p>
          ))}
        </div>
      ) : null}
      <section className="cpage__products" aria-label={`Products in ${c.title}`}>
        {c.products.length === 0 ? (
          <div className="state">
            <h2>Nothing in this collection yet</h2>
            <p>The pieces are being chosen. The main shop has everything in stock.</p>
            <Link to="/c/watches" className="btn btn--secondary">
              <span className="btn__label">Shop watches</span>
            </Link>
          </div>
        ) : (
          <ProductGrid fill={c.products.length}>
            {c.products.map((p, i) => (
              <ProductCardView key={p.id} product={p} index={i} reveal />
            ))}
          </ProductGrid>
        )}
      </section>
      <MoreCollections current={c.slug} />
    </div>
  );
}
