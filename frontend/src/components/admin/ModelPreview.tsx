import { Component, lazy, Suspense, useEffect, useState, type ReactNode } from "react";
import type { ModelParams, VariantOptions } from "@/api/types";
import { SweepLoader } from "@/components/primitives/SweepLoader";

const StageScene = lazy(() => import("@/three/Scene").then((m) => ({ default: m.StageScene })));

function webgl(): boolean {
  try {
    const c = document.createElement("canvas");
    return !!(c.getContext("webgl2") || c.getContext("webgl"));
  } catch {
    return false;
  }
}

/** Keeps the previous object identity until the value has stopped changing for `ms`, so the scene rebuilds once per pause. */
function useSettled<T>(value: T, ms: number): T {
  const key = JSON.stringify(value);
  const [settled, setSettled] = useState({ key, value });
  useEffect(() => {
    if (key === settled.key) return;
    const t = window.setTimeout(() => setSettled({ key, value }), ms);
    return () => window.clearTimeout(t);
  }, [key, value, ms, settled.key]);
  return settled.value;
}

class Gate extends Component<{ children: ReactNode; fallback: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}

/** Live 3D preview of the model params being edited. Lazy: the three.js chunk loads only when this mounts. */
export default function ModelPreview({ model, options }: { model: ModelParams; options: VariantOptions }) {
  const [wrap, setWrap] = useState<HTMLDivElement | null>(null);
  const [ready, setReady] = useState(false);
  const reduced = typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const supported = webgl();
  const stable = useSettled({ model, options }, 300);

  const fallback = (
    <div className="adm-preview__fallback">
      <p>The 3D preview is not available here.</p>
    </div>
  );
  if (!supported) return <div className="adm-preview">{fallback}</div>;
  return (
    <div className="adm-preview" ref={setWrap} role="group" aria-label="3D preview of the model">
      <Gate fallback={fallback}>
        <Suspense fallback={null}>
          <div className="adm-preview__canvas">
            <StageScene
              model={stable.model}
              options={stable.options}
              container={wrap}
              reducedMotion={reduced}
              visible
              interacted
              onInteract={() => undefined}
              onReady={() => setReady(true)}
            />
          </div>
        </Suspense>
      </Gate>
      {!ready ? (
        <div className="adm-preview__loading">
          <SweepLoader label="Loading preview" />
        </div>
      ) : null}
    </div>
  );
}
