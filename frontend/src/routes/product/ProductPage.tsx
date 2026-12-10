import { ProductImage } from "@/components/product/ProductImage";
import { WishlistHeart } from "@/components/product/WishlistHeart";
import { AnimatePresence, motion } from "motion/react";
import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useParams } from "react-router";
import { useProduct, useProducts, useRelated } from "@/api/hooks";
import { ApiError } from "@/api/errors";
import type { ProductDetail, Variant } from "@/api/types";
import { CompareToggle } from "@/components/catalog/CompareToggle";
import { ProductRail } from "@/components/catalog/ProductRail";
import { RecentlyViewedRail } from "@/components/catalog/RecentlyViewedRail";
import { recentlyViewed } from "@/features/catalog/recentlyViewed";
import { specLabelValue } from "@/lib/catalogSpecs";
import { ProductCardView, ProductGrid } from "@/components/product/ProductCard";
import { Button } from "@/components/primitives/Button";
import { Select } from "@/components/primitives/Field";
import { Icon } from "@/components/primitives/Icon";
import { Skeleton } from "@/components/primitives/Skeleton";
import { Reviews } from "@/components/reviews/Reviews";
import { Stars } from "@/components/reviews/Stars";
import { Swatch } from "@/components/primitives/Swatch";
import { useToast } from "@/components/primitives/Toast";
import { useCartUi } from "@/features/cart/CartUi";
import { useCartActions } from "@/features/cart/useCart";
import { formatMoney, optionLabel } from "@/lib/format";
import { optionColor } from "@/lib/colors";
import { useDocumentTitle } from "@/lib/useDocumentTitle";
import { optionGroups, pickVariant } from "@/routes/product/variants";
import { ProductStage } from "@/three/ProductStage";

function Price({ v }: { v: Variant }) {
  return (
    <div className="pdp__price tabular" aria-live="polite">
      <AnimatePresence mode="wait" initial={false}>
        <motion.span key={v.priceCents} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.12 }}>
          {formatMoney(v.priceCents)}
          {v.compareAtCents ? <s> {formatMoney(v.compareAtCents)}</s> : null}
        </motion.span>
      </AnimatePresence>
    </div>
  );
}

function AddButton({ variant, product, onTick }: { variant: Variant; product: ProductDetail; onTick?: () => void }) {
  const { add } = useCartActions();
  const toast = useToast();
  const { flyToCart, openDrawer } = useCartUi();
  const [tick, setTick] = useState(false);
  const busy = useRef(false);
  const soldOut = variant.available <= 0;
  const onClick = (e: React.MouseEvent<HTMLButtonElement>) => {
    if (busy.current) return;
    busy.current = true;
    const rect = e.currentTarget.getBoundingClientRect();
    const img = product.images.find((i) => i.variantId === variant.id) ?? product.image;
    add.mutate(
      { variantId: variant.id, quantity: 1 },
      {
        onSuccess: () => {
          setTick(true);
          if (img) flyToCart(img.url, rect);
          onTick?.();
          const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
          window.setTimeout(openDrawer, reduce ? 0 : 640);
          window.setTimeout(() => setTick(false), 900);
        },
        onError: (err) => {
          const msg = err instanceof ApiError ? (err.code === "out_of_stock" ? "That's all we have in stock." : err.detail ?? err.title) : "Couldn't add to cart.";
          toast.show(msg, "error");
        },
        onSettled: () => {
          busy.current = false;
        },
      },
    );
  };
  return (
    <Button variant="primary" className={`pdp__add${tick ? " pdp__add--tick" : ""}`} onClick={onClick} loading={add.isPending} disabled={soldOut}>
      {soldOut ? "Sold out" : tick ? (
        <>
          <span className="tick" aria-hidden="true">
            <Icon name="check" size={20} />
          </span>
          Added
        </>
      ) : (
        "Add to cart"
      )}
    </Button>
  );
}

function StockLabel({ v }: { v: Variant }) {
  if (v.available <= 0) return <p className="pdp__stock pdp__stock--out">Sold out in this configuration.</p>;
  if (v.available <= 3) return <p className="pdp__stock pdp__stock--low">Only {v.available} left.</p>;
  return <p className="pdp__stock">In stock</p>;
}

function ProductRails({ product }: { product: ProductDetail }) {
  const related = useRelated(product.slug);
  const isWatch = product.kind === "watch";
  return (
    <div className="pdp__rails">
      {related.data?.fits.length ? <ProductRail title={isWatch ? "Fits this watch" : "Fits these watches"} products={related.data.fits} /> : null}
      {related.isPending ? <ProductRail title="More like this" products={undefined} /> : related.data?.sameCategory.length ? <ProductRail title="More like this" products={related.data.sameCategory} /> : null}
      <RecentlyViewedRail excludeSlug={product.slug} />
    </div>
  );
}

function Loaded({ product }: { product: ProductDetail }) {
  const active = product.variants.filter((v) => v.isActive);
  const [variantId, setVariantId] = useState(() => (active.find((v) => v.available > 0) ?? active[0])?.id ?? "");
  const variant = (active.find((v) => v.id === variantId) ?? active[0]) as Variant;
  const groups = optionGroups(active);
  const still = product.images.find((i) => i.variantId === variant.id) ?? product.image;
  const mainBtn = useRef<HTMLDivElement>(null);
  const [barVisible, setBarVisible] = useState(false);
  const [fallback, setFallback] = useState(false);
  const onFallback = useCallback(() => setFallback(true), []);

  useEffect(() => {
    const el = mainBtn.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => setBarVisible(!!e && !e.isIntersecting));
    io.observe(el);
    return () => io.disconnect();
  }, []);

  const bar = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = bar.current;
    if (!barVisible || !el) return;
    const body = document.body;
    const sync = () => body.style.setProperty("--stickybar-h", `${el.offsetHeight}px`);
    sync();
    body.classList.add("has-stickybar");
    const ro = new ResizeObserver(sync);
    ro.observe(el);
    return () => {
      ro.disconnect();
      body.classList.remove("has-stickybar");
      body.style.removeProperty("--stickybar-h");
    };
  }, [barVisible]);

  useEffect(() => {
    recentlyViewed.record(product);
  }, [product]);

  const options = variant.options as Record<string, string | undefined>;
  return (
    <div className="container pdp">
      <nav className="crumbs" aria-label="Breadcrumb">
        <Link to="/">Home</Link>
        <span aria-hidden="true">/</span>
        <Link to={`/c/${product.category.slug}`}>{product.category.name}</Link>
      </nav>
      <div className="pdp__grid">
        <div className="pdp__stage">
          <motion.div layoutId={`media-${product.slug}`} className="pdp__stagewrap" transition={{ duration: 0.32, ease: [0.22, 1, 0.36, 1] }}>
            <ProductStage model={product.model} options={variant.options} still={still} kind={product.kind} name={product.name} onFallback={onFallback} />
          </motion.div>
          {product.images.length > 1 ? (
            <ul className="thumbs" aria-label="Variant images">
              {product.images.map((img) => (
                <li key={img.url}>
                  <button type="button" className={`thumb${img.variantId === variant.id ? " thumb--on" : ""}`} aria-label={`Show ${img.alt}`} aria-pressed={img.variantId === variant.id} onClick={() => img.variantId && setVariantId(img.variantId)}>
                    <ProductImage src={img.url} alt="" kind={product.kind} width={64} height={80} loading="lazy" />
                  </button>
                </li>
              ))}
            </ul>
          ) : null}
          {fallback ? <p className="pdp__note">3D view isn't available on this device, so you're seeing stills.</p> : null}
        </div>
        <div className="pdp__info" id="product-info" tabIndex={-1}>
          <h1 className="pdp__name clamp-2" title={product.name}>
            {product.name}
          </h1>
          <p className="pdp__tagline">{product.tagline}</p>
          {product.ratingCount > 0 ? (
            <a className="pdp__rating" href="#reviews" aria-label={`Rated ${product.ratingAvg.toFixed(1)} out of 5 from ${product.ratingCount} ${product.ratingCount === 1 ? "review" : "reviews"}`}>
              <Stars value={product.ratingAvg} size={18} />
              <span className="tabular">{product.ratingAvg.toFixed(1)}</span>
              <span className="muted tabular">({product.ratingCount})</span>
            </a>
          ) : null}
          <Price v={variant} />
          <div className="pdp__options">
            {groups.map((g) => {
              const swatch = ["finish", "dial", "color"].includes(g.key) || (g.key === "strap" && product.kind !== "watch") || g.key === "lugWidthMm";
              const current = options[g.key] ?? "";
              if (g.key === "lugWidthMm") {
                return (
                  <div key={g.key} className="opt">
                    <p className="opt__label" id={`opt-${g.key}`}>
                      {g.label}
                    </p>
                    <div className="opt__chips" role="radiogroup" aria-labelledby={`opt-${g.key}`}>
                      {g.values.map((val) => (
                        <button key={val} type="button" role="radio" aria-checked={val === current} className={`chip${val === current ? " chip--on" : ""}`} onClick={() => setVariantId(pickVariant(active, variant, g.key, val).id)}>
                          {val} mm
                        </button>
                      ))}
                    </div>
                  </div>
                );
              }
              if (swatch)
                return (
                  <div key={g.key} className="opt">
                    <p className="opt__label" id={`opt-${g.key}`}>
                      {g.label}: <span className="opt__value">{optionLabel(current)}</span>
                    </p>
                    <div className="opt__swatches" role="radiogroup" aria-labelledby={`opt-${g.key}`}>
                      {g.values.map((val) => (
                        <Swatch key={val} group={g.key} label={optionLabel(val)} color={optionColor(val)} selected={val === current} onSelect={() => setVariantId(pickVariant(active, variant, g.key, val).id)} />
                      ))}
                    </div>
                  </div>
                );
              return (
                <Select key={g.key} label={g.label} value={current} onChange={(e) => setVariantId(pickVariant(active, variant, g.key, e.target.value).id)}>
                  {g.values.map((val) => (
                    <option key={val} value={val}>
                      {optionLabel(val)}
                    </option>
                  ))}
                </Select>
              );
            })}
          </div>
          <div ref={mainBtn} className="pdp__cta">
            <AddButton variant={variant} product={product} />
            <WishlistHeart productId={product.id} name={product.name} className="pdp__heart" />
          </div>
          <StockLabel v={variant} />
          <CompareToggle product={product} className="pdp__compare" />
          <p className="pdp__ship">Free standard shipping over $250. Ships within two business days.</p>
          <h2 className="pdp__h2">Specifications</h2>
          <dl className="specs">
            {Object.entries(product.specs).map(([k, v]) => {
              const row = specLabelValue(k, v);
              return (
                <div key={k} className="specs__row">
                  <dt>{row.label}</dt>
                  <dd className="tabular">{row.value}</dd>
                </div>
              );
            })}
            <div className="specs__row">
              <dt>SKU</dt>
              <dd className="tabular">{variant.sku}</dd>
            </div>
          </dl>
        </div>
      </div>
      <div className="pdp__below">
        <section className="pdp__about" aria-labelledby="about-h">
          <h2 className="pdp__h2" id="about-h">
            Description
          </h2>
          <p className="pdp__desc">{product.description}</p>
        </section>
        <Reviews slug={product.slug} />
      </div>
      <ProductRails product={product} />
      <div ref={bar} className={`stickybar${barVisible ? " stickybar--on" : ""}`} aria-hidden={!barVisible}>
        <div className="stickybar__text">
          <span className="clamp-1">{product.name}</span>
          <span className="tabular">{formatMoney(variant.priceCents)}</span>
        </div>
        <AddButton variant={variant} product={product} />
      </div>
    </div>
  );
}

function NotFound() {
  const featured = useProducts(undefined, 4);
  return (
    <div className="container page">
      <h1 className="page__title">We couldn't find that product</h1>
      <p className="page__lede">It may have been retired, or the link is off.</p>
      <Link to="/c/watches" className="btn btn--primary">
        <span className="btn__label">Shop watches</span>
      </Link>
      <h2 className="pdp__h2" style={{ marginTop: "var(--space-8)" }}>
        Featured
      </h2>
      <ProductGrid>
        {(featured.data?.pages[0]?.items ?? []).map((p, i) => (
          <ProductCardView key={p.id} product={p} index={i} />
        ))}
      </ProductGrid>
    </div>
  );
}

export function ProductPage() {
  const { slug = "" } = useParams();
  const q = useProduct(slug);
  useDocumentTitle(q.data?.name);
  if (q.isError) {
    if (q.error instanceof ApiError && q.error.status === 404) return <NotFound />;
    return (
      <div className="container page">
        <div className="state">
          <h1 className="page__title">{q.error instanceof ApiError ? q.error.title : "Something went wrong"}</h1>
          <p>{q.error.message}</p>
          <Button variant="secondary" onClick={() => void q.refetch()}>
            Try again
          </Button>
        </div>
      </div>
    );
  }
  if (q.isPending)
    return (
      <div className="container pdp" aria-busy="true">
        <div className="pdp__grid">
          <div className="pdp__stage">
            <div className="stage">
              <Skeleton width="100%" height="100%" />
            </div>
          </div>
          <div className="pdp__info">
            <Skeleton width="70%" height={44} />
            <Skeleton width="50%" height={20} style={{ marginTop: 12 }} />
            <Skeleton width={120} height={28} style={{ marginTop: 16 }} />
            <Skeleton width="100%" height={48} style={{ marginTop: 32 }} />
          </div>
        </div>
      </div>
    );
  return <Loaded key={q.data.slug} product={q.data} />;
}

