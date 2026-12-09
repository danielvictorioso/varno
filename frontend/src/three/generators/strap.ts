import * as THREE from "three";
import { matte, metal, strapMaterial } from "@/three/materials";
import type { BuiltModel } from "@/three/types";
import { frame, patternTexture, roundedShape, slab } from "@/three/generators/parts";

type Opts = Record<string, string | undefined>;

const RADIUS = 2.9;
const A0 = 0.1;
const A1 = Math.PI * 2 - 0.035;
const Z = new THREE.Vector3(0, 0, 1);

function at(a: number, r = RADIUS) {
  const n = new THREE.Vector3(Math.cos(a), Math.sin(a), 0);
  const t = new THREE.Vector3(-Math.sin(a), Math.cos(a), 0);
  return { p: n.clone().multiplyScalar(r), n, t };
}

/** Rounded-rectangle section swept around the wrist loop, tapering and ending in a rounded tip. */
function ribbon(width: number, thick: number, taper: number): THREE.BufferGeometry {
  const segs = 220;
  const corner = 5;
  const per = corner * 4;
  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  const tip = 0.07;
  for (let i = 0; i <= segs; i++) {
    const u = i / segs;
    const a = A0 + u * (A1 - A0);
    const { p, n } = at(a);
    let hw = (width / 2) * (1 - taper * u);
    let ht = thick / 2;
    if (u > 1 - tip) {
      const s = (u - (1 - tip)) / tip;
      hw *= Math.sqrt(Math.max(1 - s * s, 0.0004));
      ht *= 1 - 0.55 * s * s;
    }
    const cr = Math.min(ht * 0.95, hw * 0.9);
    const centers: [number, number][] = [
      [hw - cr, ht - cr],
      [-(hw - cr), ht - cr],
      [-(hw - cr), -(ht - cr)],
      [hw - cr, -(ht - cr)],
    ];
    for (let c = 0; c < 4; c++) {
      const [cz, cn] = centers[c] as [number, number];
      for (let k = 0; k < corner; k++) {
        const ang = (c * Math.PI) / 2 + (k / (corner - 1)) * (Math.PI / 2);
        const zz = cz + Math.cos(ang) * cr;
        const nn = cn + Math.sin(ang) * cr;
        pos.push(p.x + n.x * nn, p.y + n.y * nn, zz);
        uv.push(u * 9, (c * corner + k) / per);
      }
    }
  }
  for (let i = 0; i < segs; i++) {
    for (let j = 0; j < per; j++) {
      const a = i * per + j;
      const b = i * per + ((j + 1) % per);
      idx.push(a, b, a + per, b, b + per, a + per);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}

function onStrap(a: number, n: number, ht: number) {
  const f = at(a);
  return { ...f, lift: n + ht, m: frame(f.t, f.n) };
}

function buckle(width: number, thick: number): THREE.Group {
  const g = new THREE.Group();
  const w = width + 0.14;
  const l = 0.5;
  const outline = roundedShape(l, w, 0.12).getSpacedPoints(72);
  const curve = new THREE.CatmullRomCurve3(outline.map((v) => new THREE.Vector3(v.x, v.y, 0)), true);
  const tube = new THREE.Mesh(new THREE.TubeGeometry(curve, 96, 0.036, 10, true), metal("steel"));
  g.add(tube);
  const tongue = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, l * 0.95, 10), metal("steel"));
  tongue.rotation.z = Math.PI / 2;
  tongue.position.set(0, 0, thick * 0.4);
  g.add(tongue);
  const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, w - 0.1, 10), metal("steel"));
  bar.position.set(-l / 2, 0, 0);
  g.add(bar);
  // frame plane: local x -> tangent, local y -> width (z), local z -> outward
  const f = at(0);
  g.applyMatrix4(frame(f.t, Z).setPosition(f.p.x, f.p.y, 0));
  return g;
}

function keeper(width: number, thick: number, a: number, mat: THREE.Material): THREE.Mesh {
  const outer = roundedShape(width + 0.12, thick + 0.1, 0.05);
  outer.holes.push(new THREE.Path(roundedShape(width + 0.01, thick + 0.01, 0.03).getPoints(12).reverse()));
  const geo = new THREE.ExtrudeGeometry(outer, { depth: 0.2, bevelEnabled: true, bevelSize: 0.012, bevelThickness: 0.012, bevelSegments: 2, curveSegments: 10 });
  geo.translate(0, 0, -0.1);
  const m = new THREE.Mesh(geo, mat);
  const f = at(a);
  // local x -> width (z), local y -> outward, local z -> tangent
  m.applyMatrix4(frame(Z, f.n).setPosition(f.p.x, f.p.y, 0));
  return m;
}

export function buildStrap(params: Record<string, unknown>, options: Opts): BuiltModel {
  const width = Number(options.lugWidthMm ?? params.lugWidthMm ?? 20) / 10;
  const kind = String(params.material ?? "leather");
  const key = options.strap ?? (kind === "metal" ? `${options.finish ?? "steel"}-bracelet` : "black-leather");
  const mat = strapMaterial(key) as THREE.MeshPhysicalMaterial;
  const root = new THREE.Group();
  const loop = new THREE.Group();
  root.add(loop);
  const thick = kind === "metal" ? 0.14 : kind === "nylon" ? 0.08 : 0.15;

  if (kind === "metal") {
    const arc = A1 - A0 + 0.2;
    const pitch = 0.4;
    const n = Math.floor((arc * RADIUS) / pitch);
    const step = arc / n;
    const centerGeo = slab(pitch * 0.94, width * 0.5, 0.07, thick, 0.035);
    const sideGeo = slab(pitch * 0.94, width * 0.24, 0.06, thick * 0.92, 0.03);
    const pinGeo = new THREE.CylinderGeometry(0.018, 0.018, width * 0.98, 8);
    const links = new THREE.Group();
    for (let i = 0; i < n; i++) {
      const a = A0 - 0.1 + (i + 0.5) * step;
      const f = at(a);
      const m = frame(f.t, Z).setPosition(f.p.x, f.p.y, 0);
      const c = new THREE.Mesh(centerGeo, mat);
      c.applyMatrix4(m);
      links.add(c);
      const half = frame(f.t, Z).setPosition(at(a + step / 2).p.x, at(a + step / 2).p.y, 0);
      for (const s of [-1, 1]) {
        const side = new THREE.Mesh(sideGeo, mat);
        side.applyMatrix4(half.clone().multiply(new THREE.Matrix4().makeTranslation(0, s * width * 0.37, 0)));
        links.add(side);
      }
      const pin = new THREE.Mesh(pinGeo, mat);
      pin.position.set(at(a + step / 2).p.x, at(a + step / 2).p.y, 0);
      pin.rotation.x = Math.PI / 2;
      links.add(pin);
    }
    loop.add(links);
    // Folding clasp over the gap
    const clasp = new THREE.Mesh(slab(0.95, width * 1.02, 0.1, thick * 1.5, 0.05), mat);
    const cf = at(0, RADIUS + 0.03);
    clasp.applyMatrix4(frame(cf.t, Z).setPosition(cf.p.x, cf.p.y, 0));
    loop.add(clasp);
    const button = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.05, 20), metal("black-pvd"));
    const bf = at(0, RADIUS + thick * 0.95);
    button.applyMatrix4(frame(bf.t, Z).multiply(new THREE.Matrix4().makeRotationX(Math.PI / 2)).setPosition(bf.p.x, bf.p.y, 0));
    loop.add(button);
  } else {
    const strapGeo = ribbon(width, thick, kind === "nylon" ? 0 : 0.12);
    if (kind === "nylon") {
      mat.bumpMap = patternTexture("twill", [14, 3]);
      mat.bumpScale = 1.2;
    } else {
      mat.bumpMap = patternTexture("leather", [10, 2]);
      mat.bumpScale = 0.6;
    }
    loop.add(new THREE.Mesh(strapGeo, mat));
    // Adjustment holes along the tail
    const hole = new THREE.MeshBasicMaterial({ color: "#0c0a09" });
    const holeGeo = new THREE.CircleGeometry(0.052, 20);
    const ring = new THREE.MeshStandardMaterial({ color: kind === "nylon" ? "#2a2c30" : mat.color.clone().multiplyScalar(0.55), roughness: 0.7 });
    const ringGeo = new THREE.RingGeometry(0.052, 0.07, 20);
    if (kind !== "nylon") {
      for (let i = 0; i < 7; i++) {
        const a = A1 - 0.2 - i * 0.2;
        const f = onStrap(a, 0.001, thick / 2);
        const h = new THREE.Mesh(holeGeo, hole);
        const r = new THREE.Mesh(ringGeo, ring);
        for (const o of [h, r]) {
          o.applyMatrix4(frame(f.t, Z).setPosition(f.p.x + f.n.x * (thick / 2 + 0.002), f.p.y + f.n.y * (thick / 2 + 0.002), 0));
          o.rotation.set(0, 0, 0);
          loop.add(o);
        }
      }
    }
    // Stitching along both edges
    if (params.stitching === "contrast") {
      const thread = matte("#e6d8b8", 0.8);
      const n = 150;
      const dash = new THREE.CapsuleGeometry(0.012, 0.06, 2, 6);
      for (const side of [-1, 1]) {
        const inst = new THREE.InstancedMesh(dash, thread, n);
        for (let i = 0; i < n; i++) {
          const u = 0.02 + (i / n) * 0.93;
          const a = A0 + u * (A1 - A0);
          const f = at(a);
          const hw = (width / 2) * (1 - 0.12 * u) - 0.1;
          const m = frame(f.t, f.n).setPosition(f.p.x + f.n.x * (thick / 2 + 0.003), f.p.y + f.n.y * (thick / 2 + 0.003), side * hw);
          // capsule axis is y: rotate so the dash runs along the tangent
          m.multiply(new THREE.Matrix4().makeRotationZ(-Math.PI / 2));
          inst.setMatrixAt(i, m);
        }
        loop.add(inst);
      }
    }
    // Keepers
    const keepMat = kind === "nylon" ? metal("steel") : (strapMaterial(key) as THREE.Material);
    loop.add(keeper(width * 0.96, thick, -0.45, keepMat));
    loop.add(keeper(width * 0.94, thick, -0.7, keepMat));
    loop.add(buckle(width, thick));
  }
  loop.rotation.set(0.5, -0.6, 0);
  return { group: root };
}
