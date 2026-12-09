import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import type { ModelParams, VariantOptions } from "@/api/types";
import { buildModel, disposeModel } from "@/three/buildModel";
import type { BuiltModel } from "@/three/types";
import { Controls } from "@/three/Controls";
import { GroundShadow, Studio } from "@/three/env";

type Common = { model: ModelParams; options: VariantOptions };

export function useBuilt(model: ModelParams, options: VariantOptions): BuiltModel | null {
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

export type Ground = { y: number; size: number };

/**
 * Frames a still: sits the soft floor shadow just under the model, then pulls the camera back
 * (and re-centres it) until the model and the whole shadow clear every edge with a margin.
 */
function FitStill({ built, onGround, margin = 1.08 }: { built: BuiltModel; onGround: (g: Ground) => void; margin?: number }) {
  const get = useThree((s) => s.get);
  const size = useThree((s) => s.size);
  const invalidate = useThree((s) => s.invalidate);
  useEffect(() => {
    const camera = get().camera as THREE.PerspectiveCamera;
    built.group.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(built.group);
    const shadowSize = Math.max(box.max.x - box.min.x, box.max.z - box.min.z, 4) * 1.15;
    const shadowY = box.min.y - 0.3;
    const reach = shadowSize * 0.25;
    const all = box.clone();
    all.expandByPoint(new THREE.Vector3(-shadowSize / 2, shadowY, -reach));
    all.expandByPoint(new THREE.Vector3(shadowSize / 2, shadowY, reach));
    const cx = (all.min.x + all.max.x) / 2;
    const cy = (all.min.y + all.max.y) / 2;
    const tanV = Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2);
    const tanH = tanV * (size.width / size.height);
    let dist = 18;
    for (const x of [all.min.x, all.max.x]) {
      for (const y of [all.min.y, all.max.y]) {
        for (const z of [all.min.z, all.max.z]) {
          dist = Math.max(dist, z + (Math.abs(x - cx) * margin) / tanH, z + (Math.abs(y - cy) * margin) / tanV);
        }
      }
    }
    camera.position.set(cx, cy, dist);
    camera.updateProjectionMatrix();
    onGround({ y: shadowY, size: shadowSize });
    invalidate();
  }, [built, get, size.width, size.height, margin, invalidate, onGround]);
  return null;
}

/** Fixed-camera studio still on the --surface-sunk sweep, used by the renders script. */
export function StillScene({ model, options, onReady }: Common & { onReady: () => void }) {
  const bg = useMemo(() => gradientTexture(), []);
  const built = useBuilt(model, options);
  useEffect(() => () => bg.dispose(), [bg]);
  const [ground, setGround] = useState<Ground | null>(null);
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
      {built ? <FitStill built={built} onGround={setGround} /> : null}
      {ground ? <GroundShadow y={ground.y} size={ground.size} opacity={0.4} /> : null}
      {built ? <Ready onReady={onReady} /> : null}
    </Canvas>
  );
}
