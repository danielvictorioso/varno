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

function canvasRoll(color: string): THREE.Group {
  const root = new THREE.Group();
  const len = 3.4;
  const r = 0.88;
  const canvas = leather(color);
  canvas.bumpMap = patternTexture("leather", [4, 2]);
  canvas.bumpScale = 1.2;
  const tan = leather("#8a5a35");
  tan.bumpMap = patternTexture("leather", [2, 2]);
  tan.bumpScale = 0.5;
  const body = new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, 72, 1), canvas);
  body.rotation.z = Math.PI / 2;
  root.add(body);
  // Visible spiral edge of the wrapped canvas on each end plus leather end discs.
  for (const s of [-1, 1]) {
    const disc = new THREE.Mesh(ring(r + 0.015, 0.02, 0.1, 0.03), tan);
    disc.rotation.y = Math.PI / 2;
    disc.position.x = s * (len / 2 + 0.03);
    root.add(disc);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(r * 0.86, 0.022, 10, 72), canvas);
    rim.rotation.y = Math.PI / 2;
    rim.position.x = s * (len / 2 + 0.085);
    root.add(rim);
    const rim2 = new THREE.Mesh(new THREE.TorusGeometry(r * 0.62, 0.02, 10, 72), canvas);
    rim2.rotation.y = Math.PI / 2;
    rim2.position.x = s * (len / 2 + 0.075);
    root.add(rim2);
  }
  // Two leather straps with buckles
  for (const x of [-0.95, 0.95]) {
    const band = new THREE.Mesh(ring(r + 0.045, r + 0.0, 0.3, 0.012), tan);
    band.rotation.y = Math.PI / 2;
    band.position.x = x;
    root.add(band);
    const tail = new THREE.Mesh(ringSegment(r + 0.085, r + 0.04, Math.PI - 0.1, Math.PI + 0.95, 0.27), tan);
    tail.rotation.y = Math.PI / 2;
    tail.position.x = x;
    root.add(tail);
    const bk = new THREE.Mesh(new THREE.TorusGeometry(0.15, 0.024, 8, 24), metal("steel"));
    bk.position.set(x, (r + 0.08) * Math.sin(0.22), (r + 0.08) * Math.cos(0.22));
    bk.rotation.x = -0.22;
    root.add(bk);
    const pin = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.3, 8), metal("steel"));
    pin.rotation.z = Math.PI / 2;
    pin.position.copy(bk.position);
    root.add(pin);
  }
  // Leather luggage tag
  const tag = new THREE.Mesh(slab(0.5, 0.22, 0.04, 0.04, 0.012), tan);
  tag.position.set(-len / 2 - 0.12, 0.1, 0.1);
  tag.rotation.set(0, 0, -0.5);
  root.add(tag);
  root.rotation.set(0.35, -0.5, 0.12);
  return root;
}

export function buildCase(params: Record<string, unknown>, options: Opts): BuiltModel {
  const color = optionColor(options.finish, "#b98e5c");
  const slots = Number(params.slots ?? 3);
  return { group: params.shape === "box" ? walnutBox(color, slots) : canvasRoll(color) };
}
