import * as THREE from "three";
import { optionColor } from "@/lib/colors";
import { leather, matte } from "@/three/materials";
import type { BuiltModel } from "@/three/types";

type Opts = Record<string, string | undefined>;

function rounded(w: number, h: number, r: number): THREE.Shape {
  const s = new THREE.Shape();
  s.moveTo(-w / 2 + r, -h / 2);
  s.lineTo(w / 2 - r, -h / 2);
  s.quadraticCurveTo(w / 2, -h / 2, w / 2, -h / 2 + r);
  s.lineTo(w / 2, h / 2 - r);
  s.quadraticCurveTo(w / 2, h / 2, w / 2 - r, h / 2);
  s.lineTo(-w / 2 + r, h / 2);
  s.quadraticCurveTo(-w / 2, h / 2, -w / 2, h / 2 - r);
  s.lineTo(-w / 2, -h / 2 + r);
  s.quadraticCurveTo(-w / 2, -h / 2, -w / 2 + r, -h / 2);
  return s;
}

export function buildLeather(params: Record<string, unknown>, options: Opts): BuiltModel {
  const color = optionColor(options.strap, "#5a3a25");
  const mat = leather(color);
  const root = new THREE.Group();
  const slots = Number(params.slots ?? 4);
  const geo = new THREE.ExtrudeGeometry(rounded(3.2, 2.1, 0.2), { depth: 0.1, bevelEnabled: true, bevelSize: 0.03, bevelThickness: 0.03, bevelSegments: 3 });
  const back = new THREE.Mesh(geo, mat);
  back.position.z = -0.1;
  root.add(back);
  const pocketGeo = new THREE.ExtrudeGeometry(rounded(3.0, 1.1, 0.15), { depth: 0.06, bevelEnabled: true, bevelSize: 0.02, bevelThickness: 0.02, bevelSegments: 2 });
  for (let i = 0; i < Math.min(slots, 4); i++) {
    const p = new THREE.Mesh(pocketGeo, mat);
    p.position.set(0, -0.55 + i * 0.2, 0.02 + i * 0.06);
    root.add(p);
  }
  const stitch = matte("#e6d8b8", 0.8);
  const line = new THREE.Mesh(new THREE.BoxGeometry(2.9, 0.012, 0.01), stitch);
  line.position.set(0, -1.0, 0.36);
  root.add(line);
  root.rotation.set(-0.5, -0.45, 0.05);
  return { group: root };
}
