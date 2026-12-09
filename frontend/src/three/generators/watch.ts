import * as THREE from "three";
import { optionColor } from "@/lib/colors";
import { glass, lume, matte, metal, strapMaterial } from "@/three/materials";
import type { BuiltModel } from "@/three/types";

type Opts = Record<string, string | undefined>;
const LIGHT_DIALS = new Set(["ivory", "champagne", "sand", "ash"]);

function handShape(style: string, len: number, w: number, tail = 0.12): THREE.Shape {
  const s = new THREE.Shape();
  const t = -tail;
  switch (style) {
    case "leaf":
      s.moveTo(0, t);
      s.quadraticCurveTo(w * 1.5, len * 0.35, 0, len);
      s.quadraticCurveTo(-w * 1.5, len * 0.35, 0, t);
      break;
    case "dauphine":
      s.moveTo(0, t);
      s.lineTo(w * 1.3, len * 0.3);
      s.lineTo(0, len);
      s.lineTo(-w * 1.3, len * 0.3);
      s.closePath();
      break;
    case "broad-arrow":
      s.moveTo(-w * 0.4, t);
      s.lineTo(w * 0.4, t);
      s.lineTo(w * 0.4, len * 0.62);
      s.lineTo(w * 1.5, len * 0.62);
      s.lineTo(0, len);
      s.lineTo(-w * 1.5, len * 0.62);
      s.lineTo(-w * 0.4, len * 0.62);
      s.closePath();
      break;
    case "mercedes":
      s.moveTo(-w * 0.35, t);
      s.lineTo(w * 0.35, t);
      s.lineTo(w * 0.35, len);
      s.lineTo(-w * 0.35, len);
      s.closePath();
      break;
    default: {
      // sword / skeleton-sword: tapered with a point
      s.moveTo(-w, t);
      s.lineTo(w, t);
      s.lineTo(w * 0.7, len * 0.85);
      s.lineTo(0, len);
      s.lineTo(-w * 0.7, len * 0.85);
      s.closePath();
      if (style === "skeleton-sword") {
        const h = new THREE.Path();
        h.moveTo(-w * 0.35, len * 0.2);
        h.lineTo(w * 0.35, len * 0.2);
        h.lineTo(w * 0.25, len * 0.7);
        h.lineTo(-w * 0.25, len * 0.7);
        h.closePath();
        s.holes.push(h);
      }
    }
  }
  return s;
}

function hand(style: string, len: number, w: number, mat: THREE.Material, depth: number): THREE.Group {
  const g = new THREE.Group();
  const geo = new THREE.ExtrudeGeometry(handShape(style, len, w), { depth, bevelEnabled: false });
  g.add(new THREE.Mesh(geo, mat));
  if (style === "mercedes") {
    const ring = new THREE.Mesh(new THREE.RingGeometry(w * 1.1, w * 2.2, 32), mat);
    ring.position.set(0, len * 0.66, depth + 0.001);
    g.add(ring);
  }
  return g;
}

function indices(style: string, R: number, color: THREE.Material): THREE.Group {
  const g = new THREE.Group();
  const r = R * 0.68;
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    const major = i % 3 === 0;
    let geo: THREE.BufferGeometry;
    switch (style) {
      case "dot":
        geo = new THREE.CircleGeometry(major ? R * 0.055 : R * 0.04, 20);
        break;
      case "arabic":
        geo = new THREE.PlaneGeometry(major ? R * 0.1 : R * 0.035, major ? R * 0.2 : R * 0.1);
        break;
      case "roman":
        geo = new THREE.PlaneGeometry(major ? R * 0.1 : R * 0.04, R * 0.14);
        break;
      case "block":
        geo = new THREE.PlaneGeometry(major ? R * 0.14 : R * 0.08, major ? R * 0.18 : R * 0.12);
        break;
      default:
        geo = new THREE.PlaneGeometry(R * 0.045, major ? R * 0.17 : R * 0.12);
    }
    const m = new THREE.Mesh(geo, color);
    m.position.set(Math.sin(a) * r, Math.cos(a) * r, 0.002);
    m.rotation.z = -a;
    g.add(m);
    if (style === "roman" && major) {
      const m2 = m.clone();
      m2.position.set(Math.sin(a) * r + Math.cos(a) * R * 0.08, Math.cos(a) * r - Math.sin(a) * R * 0.08, 0.002);
      g.add(m2);
    }
  }
  return g;
}

function bezelDetail(kind: string, R: number, mat: THREE.Material): THREE.Group {
  const g = new THREE.Group();
  const count = kind === "unidirectional-120" ? 60 : kind === "bidirectional-24h" ? 24 : kind === "tachymeter" ? 48 : 0;
  const geo = new THREE.BoxGeometry(R * 0.022, R * 0.07, 0.02);
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2;
    const m = new THREE.Mesh(geo, mat);
    const rr = R * 0.9;
    m.position.set(Math.sin(a) * rr, Math.cos(a) * rr, 0.215);
    m.rotation.z = -a;
    g.add(m);
  }
  return g;
}

export function buildWatch(params: Record<string, unknown>, options: Opts): BuiltModel {
  const diameter = Number(params.caseDiameterMm ?? 40);
  const lugW = Number(params.lugWidthMm ?? 20) / 10;
  const R = diameter / 20;
  const bezel = String(params.bezel ?? "smooth");
  const hands = String(params.hands ?? "sword");
  const idx = String(params.indices ?? "baton");
  const dialColor = optionColor(options.dial, "#5b6672");
  const lightDial = LIGHT_DIALS.has(options.dial ?? "");

  const caseMat = metal(options.finish);
  const dialMat = matte(dialColor, 0.45);
  const markMat = lightDial ? matte("#262a31", 0.5) : lume();
  const handMat = lightDial ? matte("#262a31", 0.35) : new THREE.MeshStandardMaterial({ color: "#dfe2e6", metalness: 0.8, roughness: 0.25 });

  const root = new THREE.Group();
  const watch = new THREE.Group();
  root.add(watch);

  // Case middle (lathe around Y, then laid down so the face looks along +z)
  const mid = new THREE.LatheGeometry(
    [
      [0.001, -0.3],
      [R * 0.9, -0.3],
      [R * 0.98, -0.22],
      [R, -0.12],
      [R, 0.1],
      [R * 0.98, 0.13],
      [R * 0.82, 0.13],
      [R * 0.82, 0.05],
      [0.001, 0.05],
    ].map(([x, y]) => new THREE.Vector2(x, y)),
    96,
  );
  const midMesh = new THREE.Mesh(mid, caseMat);
  midMesh.material.side = THREE.DoubleSide;
  midMesh.rotation.x = Math.PI / 2;
  watch.add(midMesh);

  // Bezel ring
  const bezelSides = bezel === "faceted" ? 12 : 96;
  const ring = new THREE.LatheGeometry(
    [
      [R * 0.8, 0.1],
      [R * 1.0, 0.1],
      [R * 1.0, 0.17],
      [R * 0.96, 0.22],
      [R * 0.82, 0.22],
      [R * 0.8, 0.19],
    ].map(([x, y]) => new THREE.Vector2(x, y)),
    bezelSides,
  );
  const bezelMat = bezel === "tachymeter" || bezel === "bidirectional-24h" || bezel === "unidirectional-120" ? matte("#1b1f26", 0.35) : caseMat;
  const ringMesh = new THREE.Mesh(ring, bezelMat);
  ringMesh.material.side = THREE.DoubleSide;
  ringMesh.rotation.x = Math.PI / 2;
  watch.add(ringMesh);
  watch.add(bezelDetail(bezel, R, matte("#e8e4c8", 0.5)));

  // Dial, indices, crystal
  const dial = new THREE.Mesh(new THREE.CircleGeometry(R * 0.82, 96), dialMat);
  dial.position.z = 0.1;
  watch.add(dial);
  const ringInner = new THREE.Mesh(new THREE.RingGeometry(R * 0.76, R * 0.78, 96), markMat);
  ringInner.position.z = 0.102;
  watch.add(ringInner);
  const marks = indices(idx, R, markMat);
  marks.position.z = 0.104;
  watch.add(marks);
  const crystal = new THREE.Mesh(new THREE.CircleGeometry(R * 0.84, 96), glass());
  crystal.position.z = 0.24;
  watch.add(crystal);

  // Hands
  const pivot = new THREE.Group();
  pivot.position.z = 0.125;
  watch.add(pivot);
  const hour = new THREE.Group();
  const minute = new THREE.Group();
  const second = new THREE.Group();
  hour.add(hand(hands, R * 0.5, R * 0.07, handMat, 0.012));
  minute.add(hand(hands, R * 0.76, R * 0.055, handMat, 0.014));
  hour.position.z = 0;
  minute.position.z = 0.016;
  second.position.z = 0.034;
  const secMat = new THREE.MeshBasicMaterial({ color: "#e4571e" });
  const secShape = new THREE.Shape();
  secShape.moveTo(-0.012, -R * 0.2);
  secShape.lineTo(0.012, -R * 0.2);
  secShape.lineTo(0.008, R * 0.8);
  secShape.lineTo(-0.008, R * 0.8);
  secShape.closePath();
  second.add(new THREE.Mesh(new THREE.ShapeGeometry(secShape), secMat));
  const dot = new THREE.Mesh(new THREE.CircleGeometry(R * 0.04, 24), secMat);
  second.add(dot);
  pivot.add(hour, minute, second);
  const cap = new THREE.Mesh(new THREE.CircleGeometry(R * 0.035, 24), caseMat);
  cap.position.z = 0.04;
  pivot.add(cap);

  // Crown
  const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.34, 24), caseMat);
  crown.rotation.z = Math.PI / 2;
  crown.position.set(R + 0.12, 0, -0.02);
  watch.add(crown);

  // Lugs
  const lugGeo = new THREE.BoxGeometry(0.26, 0.9, 0.34);
  for (const sx of [-1, 1])
    for (const sy of [-1, 1]) {
      const lug = new THREE.Mesh(lugGeo, caseMat);
      lug.position.set(sx * (lugW / 2 + 0.13), sy * (R * 0.92 + 0.22), -0.06);
      lug.rotation.x = sy * -0.12;
      watch.add(lug);
    }

  // Strap: segments curving away behind the case
  const strapMat = strapMaterial(options.strap);
  const bracelet = (options.strap ?? "").includes("bracelet");
  const segLen = bracelet ? 0.42 : 0.55;
  const segs = bracelet ? 6 : 5;
  const thick = bracelet ? 0.16 : options.strap === "rubber" ? 0.18 : 0.12;
  const segGeo = new THREE.BoxGeometry(lugW, bracelet ? segLen - 0.05 : segLen + 0.01, thick);
  for (const dir of [1, -1]) {
    const p = new THREE.Vector3(0, dir * (R + 0.55), -0.08);
    let angle = 0;
    for (let i = 0; i < segs; i++) {
      const m = new THREE.Mesh(segGeo, strapMat);
      angle += 0.17;
      const d = new THREE.Vector3(0, dir * Math.cos(angle), -Math.sin(angle));
      p.addScaledVector(d, segLen / 2);
      m.position.copy(p);
      m.rotation.x = dir * -angle * -1 * (dir === 1 ? -1 : 1) * -1;
      m.rotation.x = dir === 1 ? -angle : angle;
      const taper = 1 - (i / segs) * 0.18;
      m.scale.x = taper;
      watch.add(m);
      p.addScaledVector(d, segLen / 2);
    }
  }
  // Tilt so the lugs read in 3/4 view at rest
  root.rotation.y = -0.35;
  root.rotation.x = 0.08;

  const setTime = (d: Date) => {
    const ms = d.getMilliseconds();
    const s = d.getSeconds() + ms / 1000;
    const m = d.getMinutes() + s / 60;
    const h = (d.getHours() % 12) + m / 60;
    second.rotation.z = -(s / 60) * Math.PI * 2;
    minute.rotation.z = -(m / 60) * Math.PI * 2;
    hour.rotation.z = -(h / 12) * Math.PI * 2;
  };
  setTime(new Date());
  return { group: root, setTime };
}
