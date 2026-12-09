import * as THREE from "three";
import { optionColor } from "@/lib/colors";
import { matte, metal, strapMaterial } from "@/three/materials";
import type { BuiltModel } from "@/three/types";

type Opts = Record<string, string | undefined>;

export function buildStrap(params: Record<string, unknown>, options: Opts): BuiltModel {
  const width = Number(options.lugWidthMm ?? params.lugWidthMm ?? 20) / 10;
  const kind = String(params.material ?? "leather");
  const key = options.strap ?? (kind === "metal" ? `${options.finish ?? "steel"}-bracelet` : "black-leather");
  const mat = strapMaterial(key);
  const root = new THREE.Group();
  const loop = new THREE.Group();
  root.add(loop);
  const radius = 2.1;
  const thick = kind === "metal" ? 0.16 : 0.12;
  if (kind === "metal") {
    const n = 34;
    const geo = new THREE.BoxGeometry(0.4, thick, width * 0.98);
    for (let i = 0; i < n - 3; i++) {
      const a = 0.2 + (i / n) * Math.PI * 2;
      const m = new THREE.Mesh(geo, mat);
      m.position.set(Math.cos(a) * radius, Math.sin(a) * radius, 0);
      m.rotation.z = a + Math.PI / 2;
      loop.add(m);
    }
  } else {
    const s = new THREE.Shape();
    const a0 = 0.25;
    const a1 = Math.PI * 2 - 0.25;
    s.absarc(0, 0, radius + thick, a0, a1, false);
    s.absarc(0, 0, radius, a1, a0, true);
    const geo = new THREE.ExtrudeGeometry(s, { depth: width, bevelEnabled: false, curveSegments: 96 });
    geo.translate(0, 0, -width / 2);
    loop.add(new THREE.Mesh(geo, mat));
    if (params.stitching === "contrast") {
      const stitch = matte("#e6d8b8", 0.8);
      for (const z of [-width / 2 + 0.12, width / 2 - 0.12]) {
        const t = new THREE.Mesh(new THREE.TorusGeometry(radius + thick + 0.004, 0.012, 6, 120, Math.PI * 2 - 0.6), stitch);
        t.position.z = z;
        t.rotation.z = 0.3;
        loop.add(t);
      }
    }
  }
  // Buckle
  const frame = new THREE.Mesh(new THREE.TorusGeometry(0.34, 0.04, 8, 24), metal("steel"));
  frame.position.set(radius + 0.1, 0, 0);
  frame.rotation.y = Math.PI / 2;
  frame.scale.set(1, 1, width / 0.7);
  loop.add(frame);
  void optionColor;
  loop.rotation.set(0.5, -0.6, 0);
  return { group: root };
}
