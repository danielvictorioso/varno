import { useGSAP } from "@gsap/react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { useEffect, useRef, type RefObject } from "react";
import * as THREE from "three";
import type { ModelParams, VariantOptions } from "@/api/types";
import { GroundShadow, Studio } from "@/three/env";
import { useBuilt } from "@/three/Scene";
import type { BuiltModel } from "@/three/types";

gsap.registerPlugin(ScrollTrigger, useGSAP);

type Part = { obj: THREE.Object3D; z: number; y: number; dz: number; dy: number };
const SPREAD = 1;

/** Collects the parts the watch generator tagged with an explode offset. */
function collectParts(built: BuiltModel): Part[] {
  const watch = built.group.children[0];
  if (!watch) return [];
  return watch.children
    .filter((o) => o.userData.explode)
    .map((o) => ({ obj: o, z: o.position.z, y: o.position.y, dz: o.userData.explode.dz as number, dy: o.userData.explode.dy as number }));
}

const easeOut = (t: number) => 1 - Math.pow(1 - t, 3);

/** Poses the parts for scrub progress p (0 = pulled apart, 1 = assembled). */
function pose(parts: Part[], group: THREE.Object3D, p: number) {
  const apart = (1 - easeOut(Math.min(1, Math.max(0, p)))) * SPREAD;
  for (const part of parts) {
    part.obj.position.z = part.z + part.dz * apart;
    part.obj.position.y = part.y + part.dy * apart;
  }
  group.rotation.y = -0.5 - 0.55 * apart;
  group.scale.setScalar(1 - 0.26 * apart);
}

function ExplodedWatch({ built, progressRef }: { built: BuiltModel; progressRef: RefObject<number> }) {
  const partsRef = useRef<Part[]>([]);
  const invalidate = useThree((s) => s.invalidate);
  useEffect(() => {
    partsRef.current = collectParts(built);
    invalidate();
  }, [built, invalidate]);
  useFrame(() => {
    pose(partsRef.current, built.group, progressRef.current);
    built.setTime?.(new Date(2000, 0, 1, 10, 9, 36));
  });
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

function Invalidator({ targetRef }: { targetRef: RefObject<(() => void) | null> }) {
  const invalidate = useThree((s) => s.invalidate);
  useEffect(() => {
    targetRef.current = invalidate;
    return () => {
      targetRef.current = null;
    };
  }, [targetRef, invalidate]);
  return null;
}

type Props = {
  model: ModelParams;
  options: VariantOptions;
  /** Element that is pinned and scrubbed; scrolling its first 120vh assembles the watch. */
  trigger: HTMLElement;
  /** Receives scrub progress 0..1 for the tick under the stage, written straight to the DOM. */
  tick: RefObject<HTMLElement | null>;
  onReady: () => void;
};

/** Hero scene: a GSAP ScrollTrigger scrubs a plain ref; the render loop reads it and only runs when the value moves. */
export default function HeroCanvas({ model, options, trigger, tick, onReady }: Props) {
  const built = useBuilt(model, options);
  const progressRef = useRef(0);
  const invalidateRef = useRef<(() => void) | null>(null);

  useGSAP(
    () => {
      const state = { value: 0 };
      const tween = gsap.to(state, {
        value: 1,
        ease: "none",
        onUpdate: () => {
          progressRef.current = state.value;
          if (tick.current) tick.current.style.transform = `scaleX(${state.value})`;
          invalidateRef.current?.();
        },
        scrollTrigger: {
          trigger,
          start: "top 64px",
          end: () => `+=${Math.round(window.innerHeight * 1.2)}`,
          scrub: 0.4,
          pin: true,
          anticipatePin: 1,
          invalidateOnRefresh: true,
        },
      });
      return () => {
        tween.scrollTrigger?.kill();
        tween.kill();
      };
    },
    { dependencies: [trigger] },
  );

  // Fonts and the still image shift layout after mount; recompute the pin distances once the scene is up.
  useEffect(() => {
    const id = window.setTimeout(() => ScrollTrigger.refresh(), 300);
    return () => window.clearTimeout(id);
  }, [built]);

  return (
    <Canvas
      dpr={[1, 2]}
      frameloop="demand"
      camera={{ position: [0, 0, 17], fov: 34 }}
      gl={{ antialias: true, powerPreference: "high-performance" }}
      onCreated={({ gl }) => {
        gl.toneMapping = THREE.ACESFilmicToneMapping;
        gl.toneMappingExposure = 1.05;
      }}
    >
      <Studio />
      <Invalidator targetRef={invalidateRef} />
      {built ? <ExplodedWatch built={built} progressRef={progressRef} /> : null}
      <GroundShadow y={-5.2} size={9} opacity={0.4} />
      {built ? <Ready onReady={onReady} /> : null}
    </Canvas>
  );
}
