import * as THREE from "three";
import { optionColor } from "@/lib/colors";
import { fabric, glass, leather, metal, wood } from "@/three/materials";
import { patternTexture, roundedShape, slab } from "@/three/generators/parts";
import type { BuiltModel } from "@/three/types";

type Opts = Record<string, string | undefined>;

function pillow(r: number, h: number): THREE.LatheGeometry {
  const rr = 0.09;
  const pts: THREE.Vector2[] = [new THREE.Vector2(0, -h / 2), new THREE.Vector2(r, -h / 2), new THREE.Vector2(r, h / 2 - rr)];
  for (let i = 1; i <= 8; i++) {
    const a = (i / 8) * (Math.PI / 2);
    pts.push(new THREE.Vector2(r - rr + Math.cos(a) * rr, h / 2 - rr + Math.sin(a) * rr));
  }
  pts.push(new THREE.Vector2(0, h / 2));
  return new THREE.LatheGeometry(pts, 44);
}

function ringSegment(outer: number, inner: number, a0: number, a1: number, depth: number): THREE.ExtrudeGeometry {
  const s = new THREE.Shape();
  s.absarc(0, 0, outer, a0, a1, false);
  s.absarc(0, 0, inner, a1, a0, true);
  const g = new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: true, bevelSize: 0.01, bevelThickness: 0.01, bevelSegments: 2, curveSegments: 40 });
  g.translate(0, 0, -depth / 2);
  return g;
}

function ring(outer: number, inner: number, depth: number, bevel: number): THREE.ExtrudeGeometry {
  const s = new THREE.Shape();
  s.absarc(0, 0, outer, 0, Math.PI * 2, false);
  const h = new THREE.Path();
  h.absarc(0, 0, inner, 0, Math.PI * 2, true);
  s.holes.push(h);
  const g = new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: true, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 3, curveSegments: 64 });
  g.translate(0, 0, -depth / 2);
  return g;
}

function walnutBox(color: string, slots: number): THREE.Group {
  const root = new THREE.Group();
  const grain = patternTexture("wood", [2, 1]);
  grain.colorSpace = THREE.SRGBColorSpace;
  const woodMat = wood(color);
  woodMat.map = grain;
  const w = 1.2 + slots * 0.55;
  const d = 2.4;
  const base = new THREE.Mesh(slab(w, d, 0.14, 0.9, 0.05), woodMat);
  base.rotation.x = -Math.PI / 2;
  base.position.y = -0.2;
  root.add(base);
  const lining = new THREE.Mesh(slab(w - 0.34, d - 0.34, 0.08, 0.06, 0.02), fabric("#e6e0d1"));
  lining.rotation.x = -Math.PI / 2;
  lining.position.y = 0.245;
  root.add(lining);
  const cols = Math.ceil(slots / 2);
  const cushionMat = fabric("#262a31");
  const geo = pillow(0.36, 0.28);
  for (let i = 0; i < slots; i++) {
    const c = new THREE.Mesh(geo, cushionMat);
    c.position.set(-((cols - 1) * 0.74) / 2 + (i % cols) * 0.74, 0.4, i < cols ? -0.5 : 0.5);
    root.add(c);
  }
  // Glass-topped lid on a rear hinge, propped open.
  const pivot = new THREE.Group();
  pivot.position.set(0, 0.27, -d / 2 + 0.02);
  const outer = roundedShape(w, d, 0.14);
  outer.holes.push(new THREE.Path(roundedShape(w - 0.5, d - 0.5, 0.06).getPoints(16).reverse()));
  const lidGeo = new THREE.ExtrudeGeometry(outer, { depth: 0.1, bevelEnabled: true, bevelSize: 0.03, bevelThickness: 0.03, bevelSegments: 3, curveSegments: 14 });
  lidGeo.translate(0, 0, -0.05);
  const lid = new THREE.Mesh(lidGeo, woodMat);
  lid.rotation.x = -Math.PI / 2;
  lid.position.set(0, 0.05, d / 2);
  pivot.add(lid);
  const pane = new THREE.Mesh(new THREE.PlaneGeometry(w - 0.45, d - 0.45), glass());
  pane.rotation.x = -Math.PI / 2;
  pane.position.set(0, 0.05, d / 2);
  pivot.add(pane);
  pivot.rotation.x = -0.95;
  root.add(pivot);
  const brass = metal("bronze");
  for (const x of [-w * 0.3, w * 0.3]) {
    const hinge = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.5, 16), brass);
    hinge.rotation.z = Math.PI / 2;
    hinge.position.set(x, 0.27, -d / 2 - 0.03);
    root.add(hinge);
  }
  const latch = new THREE.Mesh(slab(0.34, 0.3, 0.05, 0.05, 0.015), brass);
  latch.position.set(0, 0.0, d / 2 + 0.03);
  root.add(latch);
  root.rotation.set(0.5, -0.55, 0);
  return root;
}

/** Flat spiral of rolled leather seen from the open end: layers wind outward from the core. */
function spiralEnd(rOuter: number, turns: number, thick: number): THREE.ExtrudeGeometry {
  const rIn = 0.07;
  const pitch = (rOuter - rIn) / (turns * Math.PI * 2);
  const steps = Math.round(turns * 72);
  const out: THREE.Vector2[] = [];
  const inn: THREE.Vector2[] = [];
  for (let i = 0; i <= steps; i++) {
    const th = (i / steps) * turns * Math.PI * 2;
    const rc = rIn + pitch * th;
    out.push(new THREE.Vector2(Math.cos(th) * (rc + thick * 0.5), Math.sin(th) * (rc + thick * 0.5)));
    inn.push(new THREE.Vector2(Math.cos(th) * (rc - thick * 0.5), Math.sin(th) * (rc - thick * 0.5)));
  }
  const shape = new THREE.Shape([...out, ...inn.reverse()]);
  return new THREE.ExtrudeGeometry(shape, { depth: 0.05, bevelEnabled: false });
}

/** Watch roll: leather rolled round a cushion, an overlapping flap, and a tie wrapped twice with a bow. */
function leatherRoll(color: string): THREE.Group {
  const root = new THREE.Group();
  const len = 3.4;
  const r = 0.86;
  const hide = leather(color);
  hide.bumpMap = patternTexture("leather", [4, 2]);
  hide.bumpScale = 0.9;
  const dark = leather(new THREE.Color(color).multiplyScalar(0.62).getStyle());
  const cord = leather(new THREE.Color(color).lerp(new THREE.Color("#c89a62"), 0.55).getStyle());
  const core = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.98, r * 0.98, len, 72, 1), dark);
  core.rotation.z = Math.PI / 2;
  root.add(core);
  // Open ends: the wound layers of the roll, set slightly proud so they read as edges.
  for (const s of [-1, 1]) {
    const geo = spiralEnd(r * 0.99, 3.2, 0.14);
    geo.translate(0, 0, -0.025);
    const end = new THREE.Mesh(geo, dark);
    end.rotation.y = s * Math.PI / 2;
    end.position.x = s * (len / 2 + 0.005);
    root.add(end);
  }
  // Outer flap: a thick sheet wrapping over the front with a rounded free edge.
  const flap = new THREE.Mesh(ringSegment(r + 0.1, r + 0.0, Math.PI * 0.3, Math.PI * 1.05, len * 0.985), hide);
  flap.rotation.y = Math.PI / 2;
  root.add(flap);
  const lip = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, len * 0.985, 14), hide);
  lip.rotation.z = Math.PI / 2;
  lip.position.set(0, Math.sin(Math.PI * 1.05) * (r + 0.05), -Math.cos(Math.PI * 1.05) * (r + 0.05));
  root.add(lip);
  // Tie: two turns of flat cord around the roll, a knot, and two tails.
  for (const x of [-0.12, 0.12]) {
    const wrap = new THREE.Mesh(ring(r + 0.2, r + 0.12, 0.16, 0.012), cord);
    wrap.rotation.y = Math.PI / 2;
    wrap.position.x = x;
    root.add(wrap);
  }
  const knotPos = new THREE.Vector3(0, (r + 0.2) * Math.sin(Math.PI * 1.05), -(r + 0.2) * Math.cos(Math.PI * 1.05));
  const knot = new THREE.Mesh(new THREE.SphereGeometry(0.13, 20, 14), cord);
  knot.scale.set(1.5, 1, 1);
  knot.position.copy(knotPos);
  root.add(knot);
  for (const [dx, rz] of [[-0.17, 0.22], [0.17, -0.2]] as const) {
    const tail = new THREE.Mesh(slab(0.2, 0.8, 0.06, 0.05, 0.015), cord);
    tail.position.set(dx, knotPos.y - 0.36, knotPos.z + 0.03);
    tail.rotation.set(-0.12, 0, rz);
    root.add(tail);
  }
  const stud = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.04, 20), metal("bronze"));
  stud.rotation.x = Math.PI * 0.8 - Math.PI / 2 + Math.PI / 2;
  stud.position.set(0, (r + 0.14) * Math.sin(Math.PI * 0.8), -(r + 0.14) * Math.cos(Math.PI * 0.8));
  root.add(stud);
  root.rotation.set(0.3, -0.55, 0.08);
  return root;
}

export function buildCase(params: Record<string, unknown>, options: Opts): BuiltModel {
  const color = optionColor(options.finish, "#b98e5c");
  const slots = Number(params.slots ?? 3);
  return { group: params.shape === "box" ? walnutBox(color, slots) : leatherRoll(color) };
}
