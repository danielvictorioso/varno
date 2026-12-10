import { useRef, useState } from "react";
import { Link } from "react-router";
import { useProduct, useProducts } from "@/api/hooks";
import { RecentlyViewedRail } from "@/components/catalog/RecentlyViewedRail";
import { CollectionsSection, NewInRail } from "@/components/home/CollectionsSection";
import { Collections } from "@/components/home/Collections";
import { HeroStage } from "@/components/home/HeroStage";
import { useDocumentTitle } from "@/lib/useDocumentTitle";

export function HomePage() {
  useDocumentTitle(undefined);
  const list = useProducts("watches", 1);
  const heroSlug = list.data?.pages[0]?.items[0]?.slug ?? "";
  const hero = useProduct(heroSlug);
  const [section, setSection] = useState<HTMLElement | null>(null);
  const tick = useRef<HTMLDivElement>(null);
  return (
    <>
      <section className="hero" ref={setSection}>
        <div className="container hero__grid">
          <div className="hero__copy">
            <h1 className="hero__title">Time, measured precisely.</h1>
            <p className="hero__lede">Automatic watches in steel, titanium and bronze. Built to be worn every day.</p>
            <Link to="/c/watches" className="btn btn--primary">
              <span className="btn__label">Shop watches</span>
            </Link>
          </div>
          <HeroStage
            product={heroSlug ? hero.data : undefined}
            trigger={section}
            tick={tick}
            error={list.isError || hero.isError || (list.isSuccess && !heroSlug)}
            onRetry={() => void (list.isError ? list.refetch() : hero.refetch())}
          />
        </div>
      </section>
      <CollectionsSection />
      <NewInRail />
      <Collections />
      <div className="container home-recent">
        <RecentlyViewedRail />
      </div>
    </>
  );
}
