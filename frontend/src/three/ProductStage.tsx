import { ProductImage } from "@/components/product/ProductImage";
import { Component, lazy, Suspense, useCallback, useEffect, useState, type ReactNode } from "react";
import type { Image, ModelParams, VariantOptions } from "@/api/types";
import { SweepLoader } from "@/components/primitives/SweepLoader";

const StageScene = lazy(() => import("@/three/Scene").then((m) => ({ default: m.StageScene })));

export function webglAvailable(): boolean {
  try {
    const c = document.createElement("canvas");
    return !!(c.getContext("webgl2") || c.getContext("webgl"));
  } catch {
    return false;
  }
}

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

export type ProductStageProps = {
  model: ModelParams;
  options: VariantOptions;
  still: Image | null;
  kind?: string;
  name: string;
  onFallback?: () => void;
};

export function ProductStage({ model, options, still, kind, name, onFallback }: ProductStageProps) {
  const [wrap, setWrap] = useState<HTMLDivElement | null>(null);
  const [mounted, setMounted] = useState(false);
  const [visible, setVisible] = useState(false);
  const [ready, setReady] = useState(false);
  const [interacted, setInteracted] = useState(false);
  const [failed, setFailed] = useState(() => !webglAvailable() || saveData());
  const reduced = useReducedMotion();

  useEffect(() => {
    if (failed) onFallback?.();
  }, [failed, onFallback]);

  useEffect(() => {
    const el = wrap;
    if (!el || failed) return;
    const io = new IntersectionObserver(([e]) => {
      if (!e) return;
      setVisible(e.isIntersecting);
      if (e.isIntersecting) setMounted(true);
    });
    io.observe(el);
    return () => io.disconnect();
  }, [failed, wrap]);

  const onReady = useCallback(() => setReady(true), []);
  const onInteract = useCallback(() => setInteracted(true), []);
  const describe = `Interactive 3D model of ${name}. Drag or use the arrow keys to rotate, scroll or pinch to zoom.`;

  return (
    <div className="stage-block">
      {!failed ? (
        <a className="skip-viewer" href="#product-info">
          Skip 3D viewer
        </a>
      ) : null}
      <div
        ref={setWrap}
        className={`stage${ready ? " stage--ready" : ""}`}
        tabIndex={failed ? undefined : 0}
        role={failed ? undefined : "group"}
        aria-roledescription={failed ? undefined : "3D viewer"}
        aria-label={failed ? undefined : `${name} 3D viewer`}
        aria-describedby="stage-desc"
      >
        <ProductImage className="stage__still" src={still?.url} alt={still?.alt ?? name} kind={kind} name={name} width={800} height={1000} />
        {!failed && mounted ? (
          <ErrorGate onError={() => setFailed(true)}>
            <Suspense fallback={null}>
              <div className="stage__canvas">
                <StageScene
                  model={model}
                  options={options}
                  container={wrap}
                  reducedMotion={reduced}
                  visible={visible}
                  interacted={interacted}
                  onInteract={onInteract}
                  onReady={onReady}
                />
              </div>
            </Suspense>
          </ErrorGate>
        ) : null}
        {!failed && !ready ? (
          <div className="stage__loading">
            <SweepLoader label="Loading 3D model" />
          </div>
        ) : null}
        {!failed && ready ? (
          <svg className={`stage__hint${interacted ? " stage__hint--off" : ""}`} viewBox="0 0 100 100" aria-hidden="true">
            <circle cx="50" cy="50" r="46" fill="none" stroke="var(--signal)" strokeWidth="0.6" strokeDasharray="10 8" strokeLinecap="round" />
          </svg>
        ) : null}
      </div>
      <p id="stage-desc" className={failed ? "sr-only" : "stage__caption"}>
        {failed ? `${name}, shown as a still image.` : describe}
      </p>
    </div>
  );
}


class ErrorGate extends Component<{ children: ReactNode; onError: () => void }, { failed: boolean }> {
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
