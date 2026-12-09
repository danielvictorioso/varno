import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import type { ModelParams, VariantOptions } from "@/api/types";
import { buildModel, disposeModel } from "@/three/buildModel";
import type { BuiltModel } from "@/three/types";
import { Controls } from "@/three/Controls";
import { GroundShadow, Studio } from "@/three/env";

type Common = { model: ModelParams; options: VariantOptions };

function useBuilt(model: ModelParams, options: VariantOptions): BuiltModel | null {
  const [built, setBuilt] = useState<BuiltModel | null>(null);
  useEffect(() => {
    let live = true;
    let mine: BuiltModel | null = null;
    void buildModel(model, options).then((b) => {
      if (!live) return disposeModel(b.group);
      mine = b;
      setBuilt(b);
    });
    return () => {
      live = false;
      if (mine) disposeModel(mine.group);
    };
  }, [model, options]);
  return built;
}

function Model({ built, fixedTime, animate }: { built: BuiltModel; fixedTime?: Date; animate: boolean }) {
  useFrame(() => {
    if (built.setTime) built.setTime(fixedTime ?? new Date());
  });
  const invalidate = useThree((s) => s.invalidate);
  useEffect(() => {
    if (!animate) invalidate();
  }, [animate, built, invalidate]);
  return <primitive object={built.group} />;
}

function Ready({ onReady }: { onReady: () => void }) {
  const done = useRef(false);
  useFrame(() => {
    if (!done.current) {
      done.current = true;
      onReady();
    }
  });
  return null;
}

export function StageScene({
  model,
  options,
  container,
  reducedMotion,
  visible,
  interacted,
  onInteract,
  onReady,
}: Common & {
  container: HTMLElement | null;
  reducedMotion: boolean;
  visible: boolean;
  interacted: boolean;
  onInteract: () => void;
  onReady: () => void;
}) {
  const animate = visible && !reducedMotion;
  const built = useBuilt(model, options);
  return (
    <Canvas
      dpr={[1, 2]}
      frameloop={animate ? "always" : "demand"}
      camera={{ position: [0, 0, 17], fov: 34 }}
      gl={{ antialias: true, powerPreference: "high-performance" }}
      onCreated={({ gl }) => {
        gl.toneMapping = THREE.ACESFilmicToneMapping;
        gl.toneMappingExposure = 1.05;
      }}
    >
      <Studio />
      {built ? <Model built={built} animate={animate} /> : null}
      <GroundShadow y={-5.2} size={9} opacity={0.4} />
      <Controls container={container} autoRotate={animate && !interacted} onInteract={onInteract} />
      {built ? <Ready onReady={onReady} /> : null}
    </Canvas>
  );
}

function gradientTexture(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 256;
  c.height = 320;
  const g = c.getContext("2d");
  if (g) {
    const grad = g.createRadialGradient(128, 130, 10, 128, 160, 230);
    grad.addColorStop(0, "#eef0ed");
    grad.addColorStop(1, "#d9dcd8");
    g.fillStyle = grad;
    g.fillRect(0, 0, 256, 320);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** Fixed-camera studio still on the --surface-sunk sweep, used by the renders script. */
export function StillScene({ model, options, onReady }: Common & { onReady: () => void }) {
  const bg = useMemo(() => gradientTexture(), []);
  const built = useBuilt(model, options);
  useEffect(() => () => bg.dispose(), [bg]);
  const time = useMemo(() => new Date(2000, 0, 1, 10, 9, 36), []);
  return (
    <Canvas
      frameloop="demand"
      dpr={1}
      camera={{ position: [0, 0, 18], fov: 34 }}
      gl={{ antialias: true, preserveDrawingBuffer: true }}
      onCreated={({ gl, scene }) => {
        gl.toneMapping = THREE.ACESFilmicToneMapping;
        scene.background = bg;
      }}
    >
      <Studio />
      {built ? <Model built={built} animate={false} fixedTime={time} /> : null}
      <GroundShadow y={-5.4} size={9} opacity={0.3} />
      {built ? <Ready onReady={onReady} /> : null}
    </Canvas>
  );
}
