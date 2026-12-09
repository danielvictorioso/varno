import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useRef } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";

/** Damped orbit controls (rotate and zoom, no pan), auto-rotate until first touch, arrow-key rotation. */
export function Controls({
  container,
  autoRotate,
  onInteract,
}: {
  container: HTMLElement | null;
  autoRotate: boolean;
  onInteract: () => void;
}) {
  const camera = useThree((s) => s.camera);
  const gl = useThree((s) => s.gl);
  const invalidate = useThree((s) => s.invalidate);
  const ref = useRef<OrbitControls | null>(null);
  const interact = useRef(onInteract);
  useEffect(() => {
    interact.current = onInteract;
  }, [onInteract]);

  useEffect(() => {
    const c = new OrbitControls(camera, gl.domElement);
    c.enablePan = false;
    c.enableDamping = true;
    c.dampingFactor = 0.08;
    c.minDistance = 9;
    c.maxDistance = 26;
    c.minPolarAngle = Math.PI * 0.25;
    c.maxPolarAngle = Math.PI * 0.75;
    c.autoRotateSpeed = 0.4;
    const start = () => interact.current();
    const change = () => invalidate();
    c.addEventListener("start", start);
    c.addEventListener("change", change);
    ref.current = c;
    return () => {
      c.removeEventListener("start", start);
      c.removeEventListener("change", change);
      c.dispose();
      ref.current = null;
    };
  }, [camera, gl, invalidate]);

  useEffect(() => {
    if (ref.current) ref.current.autoRotate = autoRotate;
  }, [autoRotate]);

  useEffect(() => {
    if (!container) return;
    const onKey = (e: KeyboardEvent) => {
      const c = ref.current;
      if (!c) return;
      const step = 0.2;
      const offset = camera.position.clone().sub(c.target);
      const s = new THREE.Spherical().setFromVector3(offset);
      if (e.key === "ArrowLeft") s.theta -= step;
      else if (e.key === "ArrowRight") s.theta += step;
      else if (e.key === "ArrowUp") s.phi = Math.max(c.minPolarAngle, s.phi - step);
      else if (e.key === "ArrowDown") s.phi = Math.min(c.maxPolarAngle, s.phi + step);
      else if (e.key === "+" || e.key === "=") s.radius = Math.max(c.minDistance, s.radius - 1.5);
      else if (e.key === "-") s.radius = Math.min(c.maxDistance, s.radius + 1.5);
      else return;
      e.preventDefault();
      interact.current();
      camera.position.copy(c.target).add(offset.setFromSpherical(s));
      c.update();
      invalidate();
    };
    container.addEventListener("keydown", onKey);
    return () => container.removeEventListener("keydown", onKey);
  }, [container, camera, invalidate]);

  useFrame(() => {
    ref.current?.update();
  });
  return null;
}
