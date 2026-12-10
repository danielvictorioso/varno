import { ProductImage } from "@/components/product/ProductImage";
import { Component, lazy, Suspense, useEffect, useState, type ReactNode, type RefObject } from "react";
import { Link } from "react-router";
import type { ProductDetail } from "@/api/types";
import { Button } from "@/components/primitives/Button";
import { formatMoney } from "@/lib/format";
import { webglAvailable } from "@/three/ProductStage";

const HeroCanvas = lazy(() => import("@/three/HeroCanvas"));

function saveData(): boolean {
  const c = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
  return !!c?.saveData;
}

function useReducedMotion(): boolean {
  const [r, setR] = useState(() => window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const h = () => setR(mq.matches);
    mq.addEventListener("change", h);
    return () => mq.removeEventListener("change", h);
  }, []);
  return r;
}

/**
 * The hero stage. The assembled still is always in the page (it is the first paint and the fallback);
 * the exploded 3D watch is mounted on top of it only where WebGL, motion and data settings allow.
 */
export function HeroStage({
  product,
  trigger,
  tick,
  error,
  onRetry,
}: {
  error?: boolean;
  onRetry?: () => void;
  product: ProductDetail | undefined;
  trigger: HTMLElement | null;
  tick: RefObject<HTMLDivElement | null>;
}) {
  const reduced = useReducedMotion();
  const [capable] = useState(() => webglAvailable() && !saveData());
  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState(false);
  const live = capable && !reduced && !failed && !!product && !!trigger;
  const ready = loaded && live;
  const variant = product?.variants.find((v) => v.isActive && v.available > 0) ?? product?.variants[0];
  return (
    <div className="herostage">
      <div className={`herostage__frame${ready ? " herostage__frame--live" : ""}`}>
        {product ? (
          <ProductImage className="herostage__still" src={product.image?.url} alt={product.image?.alt ?? product.name} kind={product.kind} name={product.name} width={800} height={1000} fetchPriority="high" />
        ) : error ? (
          <div className="herostage__error state" role="alert">
            <p>The featured watch didn&rsquo;t load.</p>
            {onRetry ? (
              <Button variant="secondary" size="sm" onClick={onRetry}>
                Retry
              </Button>
            ) : null}
          </div>
        ) : (
          <div className="herostage__still herostage__still--empty skeleton" aria-hidden="true" />
        )}
        {live && product && variant && trigger ? (
          <Suspense fallback={null}>
            <div className="herostage__canvas" aria-hidden="true">
              <ErrorCatch onError={() => setFailed(true)}>
                <HeroCanvas model={product.model} options={variant.options} trigger={trigger} tick={tick} onReady={() => setLoaded(true)} />
              </ErrorCatch>
            </div>
          </Suspense>
        ) : null}
        {live ? (
          <div className="herostage__rule" aria-hidden="true">
            <div ref={tick} className="herostage__tick" />
          </div>
        ) : null}
      </div>
      {product ? (
        <Link to={`/p/${product.slug}`} className="herostage__cap">
          <span className="herostage__name">{product.name}</span>
          <span className="tabular herostage__price">From {formatMoney(product.fromPriceCents)}</span>
        </Link>
      ) : null}
    </div>
  );
}


class ErrorCatch extends Component<{ children: ReactNode; onError: () => void }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch() {
    this.props.onError();
  }
  render() {
    return this.state.failed ? null : this.props.children;
  }
}
