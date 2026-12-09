import * as THREE from "three";
import { matte, metal, strapMaterial } from "@/three/materials";
import type { BuiltModel } from "@/three/types";
import { braceletLinks, frame, loopFrames, patternTexture, roundedShape, sampleFrames, slab, stitchStrip, sweep, type StripFrame } from "@/three/generators/parts";

type Opts = Record<string, string | undefined>;

const RX = 3.1;
const RY = 2.6;
const A0 = 0.12;
const A1 = Math.PI * 2 - 0.12;
const Z = new THREE.Vector3(0, 0, 1);

function at(a: number, radial = 0) {
  const n = new THREE.Vector3(RY * Math.cos(a), RX * Math.sin(a), 0).normalize();
  const t = new THREE.Vector3(-RX * Math.sin(a), RY * Math.cos(a), 0).normalize();
  const p = new THREE.Vector3(RX * Math.cos(a), RY * Math.sin(a), 0).addScaledVector(n, radial);
  return { p, n, t };
}

/** Polished pin buckle: rounded frame, tongue and roller bar, lying across the loop at angle 0. */
function buckle(width: number, thick: number): THREE.Group {
  const g = new THREE.Group();
  const mat = metal("steel", "polished");
  const w = width + 0.14;
  const l = 0.5;
  const outline = roundedShape(l, w, 0.12).getSpacedPoints(72);
  const curve = new THREE.CatmullRomCurve3(outline.map((v) => new THREE.Vector3(v.x, v.y, 0)), true);
  g.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 96, 0.036, 10, true), mat));
  const tongue = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, l * 0.95, 10), mat);
  tongue.rotation.z = Math.PI / 2;
  tongue.position.set(0, 0, thick * 0.4);
  g.add(tongue);
  const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, w - 0.1, 10), mat);
  bar.position.set(-l / 2, 0, 0);
  g.add(bar);
  const f = at(0, thick * 0.6);
  g.applyMatrix4(frame(f.t, Z).setPosition(f.p.x, f.p.y, 0));
  return g;
}

/** A loop around both strap layers: metal on NATO straps, stitched leather on leather straps. */
function keeper(width: number, height: number, a: number, mat: THREE.Material, thread: THREE.Material | null, radial: number): THREE.Group {
  const g = new THREE.Group();
  const outer = roundedShape(width + 0.12, height + 0.1, 0.05);
  outer.holes.push(new THREE.Path(roundedShape(width + 0.01, height + 0.01, 0.03).getPoints(12).reverse()));
  const geo = new THREE.ExtrudeGeometry(outer, { depth: 0.2, bevelEnabled: true, bevelSize: 0.015, bevelThickness: 0.015, bevelSegments: 3, curveSegments: 10 });
  geo.translate(0, 0, -0.1);
  g.add(new THREE.Mesh(geo, mat));
  if (thread) {
    // cross-stitch row on the outer face of the keeper
    const dash = new THREE.CapsuleGeometry(0.011, 0.045, 2, 5);
    const inst = new THREE.InstancedMesh(dash, thread, 12);
    const m = new THREE.Matrix4();
    let k = 0;
    for (const dz of [-0.06, 0.06])
      for (let i = 0; i < 6; i++) {
        // capsule axis y -> across the width (local x), local y of keeper -> outward
        m.makeRotationZ(Math.PI / 2).setPosition(-width / 2 + 0.1 + (i / 5) * (width - 0.2), height / 2 + 0.065 + 0.012, dz);
        inst.setMatrixAt(k++, m);
      }
    g.add(inst);
  }
  const f = at(a, radial);
  // local x -> width (z), local y -> outward, local z -> tangent
  g.applyMatrix4(frame(Z, f.n).setPosition(f.p.x, f.p.y, 0));
  return g;
}

export function buildStrap(params: Record<string, unknown>, options: Opts): BuiltModel {
  const width = Number(options.lugWidthMm ?? params.lugWidthMm ?? 20) / 10;
  const kind = String(params.material ?? "leather");
  const key = options.strap ?? (kind === "metal" ? `${options.finish ?? "steel"}-bracelet` : "black-leather");
  const root = new THREE.Group();
  const loop = new THREE.Group();
  root.add(loop);
  const thick = kind === "metal" ? 0.15 : kind === "nylon" ? 0.09 : 0.16;
  const taper = (u: number) => width * (1 - (kind === "leather" ? 0.12 : 0) * u);

  if (kind === "metal") {
    const finish = key.startsWith("titanium") || options.finish === "titanium" ? "titanium" : options.finish === "black-pvd" ? "black-pvd" : "steel";
    const plM = metal(finish, "polished");
    const brM = metal(finish, "brushed");
    const frames = loopFrames(RX, RY, A0 - 0.1, A1 + 0.1, () => width, thick);
    loop.add(...braceletLinks(frames, width, plM, brM, 0.4, 0.1));
    // Folding clasp over the gap
    const clasp = new THREE.Mesh(slab(0.95, width * 1.02, 0.1, thick * 1.5, 0.05), plM);
    const cf = at(0, 0.03);
    clasp.applyMatrix4(frame(cf.t, Z).setPosition(cf.p.x, cf.p.y, 0));
    loop.add(clasp);
    const button = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.05, 20), metal("black-pvd", "polished"));
    const bf = at(0, thick * 0.95);
    button.applyMatrix4(frame(bf.t, Z).multiply(new THREE.Matrix4().makeRotationX(Math.PI / 2)).setPosition(bf.p.x, bf.p.y, 0));
    loop.add(button);
  } else {
    const mat = strapMaterial(key) as THREE.MeshPhysicalMaterial;
    const nylon = kind === "nylon";
    if (nylon) {
      mat.bumpMap = patternTexture("twill", [0.62, 0.62]);
      mat.bumpScale = 2.4;
    } else {
      mat.bumpMap = patternTexture("leather", [0.85, 0.85]);
      mat.bumpScale = 1.6;
    }
    const main = loopFrames(RX, RY, A0, A1, taper, thick);
    loop.add(new THREE.Mesh(sweep(main, { corner: 5 }), mat));
    // The free tail lies over the start of the strap and passes through the keepers.
    const tail = loopFrames(RX, RY, -0.02, 1.3, (u) => taper(0) * (1 - 0.1 * u), thick, thick * 1.02, 80);
    loop.add(new THREE.Mesh(sweep(tail, { corner: 5, tip: 0.12 }), mat));
    const thread = kind === "leather" && params.stitching === "contrast" ? matte("#e6d8b8", 0.8) : null;
    if (thread) {
      loop.add(stitchStrip(main, thread, 0.1, 0.03, 0.97, 0.1));
      loop.add(stitchStrip(tail, thread, 0.1, 0.02, 0.85, 0.1));
    }
    if (!nylon) {
      // Adjustment holes along the buckle half
      const hole = new THREE.InstancedMesh(new THREE.CircleGeometry(0.05, 16), new THREE.MeshBasicMaterial({ color: "#0c0a09" }), 7);
      const rim = new THREE.InstancedMesh(new THREE.RingGeometry(0.05, 0.075, 16), new THREE.MeshStandardMaterial({ color: mat.color.clone().multiplyScalar(0.55), roughness: 0.7 }), 7);
      const m = new THREE.Matrix4();
      const total = (main[main.length - 1] as StripFrame).s;
      for (let i = 0; i < 7; i++) {
        const f = sampleFrames(main, total - 0.7 - i * 0.55);
        const q = f.p.clone().addScaledVector(f.n, thick / 2 + 0.003);
        m.makeBasis(new THREE.Vector3(0, 0, -1), f.t, f.n).setPosition(q);
        hole.setMatrixAt(i, m);
        rim.setMatrixAt(i, m);
      }
      loop.add(hole, rim);
    }
    // Keepers are woven or leather loops in the strap colour with a stitched box, never bare metal.
    const keepMat = strapMaterial(key) as THREE.Material;
    const keepThread = matte(nylon ? "#d9d3c4" : "#e6d8b8", 0.8);
    for (const a of [0.55, 0.95]) loop.add(keeper(width * 0.96, thick * 2, a, keepMat, keepThread, thick * 0.5));
    loop.add(buckle(width, thick));
  }
  loop.rotation.set(0.62, -0.55, 0.05);
  return { group: root };
}
