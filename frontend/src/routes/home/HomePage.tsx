import { Link } from "react-router";
import { useProducts } from "@/api/hooks";
import { Skeleton } from "@/components/primitives/Skeleton";
import { useDocumentTitle } from "@/lib/useDocumentTitle";
import { ProductListing } from "@/routes/category/ProductListing";

export function HomePage() {
  useDocumentTitle(undefined);
  const q = useProducts("watches", 1);
  const hero = q.data?.pages[0]?.items[0];
  return (
    <>
      <section className="hero">
        <div className="container hero__grid">
          <div className="hero__copy">
            <h1 className="hero__title">Time, measured precisely.</h1>
            <p className="hero__lede">Automatic watches in steel, titanium and bronze. Built to be worn every day.</p>
            <Link to="/c/watches" className="btn btn--primary">
              <span className="btn__label">Shop watches</span>
            </Link>
          </div>
          <div className="hero__media">
            {hero ? (
              <Link to={`/p/${hero.slug}`} aria-label={`${hero.name}, featured`}>
                <img src={hero.image.url} alt={hero.image.alt} width={800} height={1000} fetchPriority="high" />
              </Link>
            ) : (
              <Skeleton width="100%" height="100%" />
            )}
          </div>
        </div>
      </section>
      <section className="container section">
        <h2 className="section__title">Featured</h2>
        <ProductListing limit={8} featuredWide />
      </section>
    </>
  );
}
