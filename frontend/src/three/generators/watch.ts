import * as THREE from "three";
import { optionColor } from "@/lib/colors";
import { glass, lume, matte, metal, strapMaterial } from "@/three/materials";
import type { BuiltModel } from "@/three/types";
import { addComplication, bezelRing, gmtHand } from "@/three/generators/complications";
import { braceletLinks, filletProfile, mergeGeos, patternTexture, slab, strapSpine, stitchStrip, sweep, type StripFrame } from "@/three/generators/parts";

type Opts = Record<string, string | undefined>;
const LIGHT_DIALS = new Set(["ivory", "champagne", "sand", "ash"]);
const SEG = 128;

function handShape(style: string, len: number, w: number, tail = 0.14): THREE.Shape {
  const s = new THREE.Shape();
  const t = -tail;
  switch (style) {
    case "leaf":
      s.moveTo(0, t);
      s.quadraticCurveTo(w * 1.7, len * 0.35, 0, len);
      s.quadraticCurveTo(-w * 1.7, len * 0.35, 0, t);
      break;
    case "dauphine":
      s.moveTo(0, t);
      s.lineTo(w * 1.3, len * 0.3);
      s.lineTo(0, len);
      s.lineTo(-w * 1.3, len * 0.3);
      s.closePath();
      break;
    case "baton":
      s.moveTo(-w * 0.6, t);
      s.lineTo(w * 0.6, t);
      s.lineTo(w * 0.5, len);
      s.lineTo(-w * 0.5, len);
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

const DEPTH = 0.01;
const BEV = 0.005;

/** Polished, slightly thick hand with a bevelled edge; lume inlay on the dark-dial variants. */
function hand(style: string, len: number, w: number, mat: THREE.Material, lumeMat: THREE.Material | null): THREE.Group {
  const g = new THREE.Group();
  const opts = { depth: DEPTH, bevelEnabled: true, bevelSize: BEV, bevelThickness: BEV, bevelSegments: 1, curveSegments: 12 };
  g.add(new THREE.Mesh(new THREE.ExtrudeGeometry(handShape(style, len, w), opts), mat));
  if (lumeMat && style !== "skeleton-sword" && style !== "mercedes") {
    const inlay = new THREE.ExtrudeGeometry(handShape(style, len * 0.62, w * 0.5, -len * 0.14), { depth: 0.004, bevelEnabled: false, curveSegments: 8 });
    inlay.translate(0, 0, DEPTH + BEV + 0.001);
    g.add(new THREE.Mesh(inlay, lumeMat));
  }
  if (style === "mercedes") {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(w * 1.45, w * 0.32, 10, 40), mat);
    ring.scale.z = 0.45;
    ring.position.set(0, len * 0.72, DEPTH / 2);
    g.add(ring);
  }
  return g;
}

function indexShapes(style: string, R: number, major: boolean): { w: number; h: number; r: number }[] {
  switch (style) {
    case "dot":
      return [{ w: major ? R * 0.11 : R * 0.08, h: major ? R * 0.11 : R * 0.08, r: R }];
    case "arabic":
      return [{ w: major ? R * 0.1 : R * 0.04, h: major ? R * 0.2 : R * 0.11, r: R * 0.012 }];
    case "roman":
      return major
        ? [
            { w: R * 0.042, h: R * 0.15, r: R * 0.01 },
            { w: R * 0.042, h: R * 0.15, r: R * 0.01 },
          ]
        : [{ w: R * 0.042, h: R * 0.12, r: R * 0.01 }];
    case "block":
      return [{ w: major ? R * 0.14 : R * 0.08, h: major ? R * 0.18 : R * 0.12, r: R * 0.012 }];
    default:
      return [{ w: R * 0.055, h: major ? R * 0.17 : R * 0.12, r: R * 0.012 }];
  }
}

/** Applied (raised, bevelled) indices; one merged geometry for the metal and one for the lume infill. */
function indices(style: string, R: number, skip: Set<number> = new Set()): { metalGeo: THREE.BufferGeometry; lumeGeo: THREE.BufferGeometry } {
  const m: THREE.BufferGeometry[] = [];
  const l: THREE.BufferGeometry[] = [];
  const r = R * 0.68;
  const mat = new THREE.Matrix4();
  const infill = new THREE.Matrix4();
  for (let i = 0; i < 12; i++) {
    if (skip.has(i)) continue;
    const a = (i / 12) * Math.PI * 2;
    const major = i % 3 === 0;
    const shapes = indexShapes(style, R, major);
    shapes.forEach((sh, k) => {
      const off = shapes.length === 2 ? (k === 0 ? -1 : 1) * R * 0.04 : 0;
      const body = slab(sh.w, sh.h, Math.min(sh.r, sh.w / 2, sh.h / 2), 0.03, 0.01, 2, 6);
      const x = Math.sin(a) * r + Math.cos(a) * off;
      const y = Math.cos(a) * r - Math.sin(a) * off;
      mat.makeRotationZ(-a).setPosition(x, y, 0.115);
      body.applyMatrix4(mat);
      m.push(body);
      const inset = slab(sh.w * 0.45, sh.h * 0.72, Math.min(sh.r, sh.w * 0.2), 0.006, 0.002, 1, 5);
      infill.makeTranslation(0, 0, 0.0155);
      inset.applyMatrix4(infill);
      inset.applyMatrix4(mat);
      l.push(inset);
    });
  }
  return { metalGeo: mergeGeos(m), lumeGeo: mergeGeos(l) };
}

function latheZ(profile: THREE.Vector2[], segments = SEG): THREE.BufferGeometry {
  const g = new THREE.LatheGeometry(profile, segments);
  g.rotateX(Math.PI / 2);
  return g;
}

/** Side profile of one lug in (z, y): rises out of the case, curves down, ends with a rounded tip. */
function lugGeometry(R: number, thick: number, sy: 1 | -1): THREE.BufferGeometry {
  let pts: [number, number][] = [
    [-0.24, R * 0.62],
    [0.075, R * 0.62],
    [0.08, R * 0.95],
    [0.01, R + 0.22],
    [-0.13, R + 0.5],
    [-0.27, R + 0.46],
    [-0.29, R + 0.2],
    [-0.27, R * 0.9],
  ];
  if (sy < 0) pts = pts.map(([z, y]): [number, number] => [z, -y]).reverse();
  const f = filletProfile([...pts, pts[0] as [number, number]], 0.06, 4);
  const geo = new THREE.ExtrudeGeometry(new THREE.Shape(f), { depth: thick - 0.06, bevelEnabled: true, bevelSize: 0.03, bevelThickness: 0.03, bevelSegments: 3, curveSegments: 4 });
  geo.translate(0, 0, -(thick - 0.06) / 2);
  // shape x -> world z, shape y -> world y, extrusion -> world -x (a pure rotation)
  geo.applyMatrix4(new THREE.Matrix4().makeBasis(new THREE.Vector3(0, 0, 1), new THREE.Vector3(0, 1, 0), new THREE.Vector3(-1, 0, 0)));
  return geo;
}

/** Greyscale sunburst vignette multiplied into the dial colour: fine radial grain plus a soft fall-off to the edge. */
function sunburst(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = c.height = 256;
  const g = c.getContext("2d");
  if (g) {
    for (let i = 0; i < 180; i++) {
      const a0 = (i / 180) * Math.PI * 2;
      const v = i % 2 === 0 ? 250 : 238;
      g.fillStyle = `rgb(${v},${v},${v})`;
      g.beginPath();
      g.moveTo(128, 128);
      g.arc(128, 128, 182, a0, a0 + (Math.PI * 2) / 180 + 0.01);
      g.fill();
    }
    const grad = g.createRadialGradient(100, 90, 10, 128, 128, 128);
    grad.addColorStop(0, "rgba(255,255,255,0.0)");
    grad.addColorStop(1, "rgba(0,0,0,0.38)");
    g.fillStyle = grad;
    g.fillRect(0, 0, 256, 256);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function darker(color: string, k: number): string {
  return new THREE.Color(color).multiplyScalar(k).getStyle();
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
  const comp = typeof params.complication === "string" ? params.complication : "";
  const finish = options.finish ?? "steel";
  const accent = finish === "black-pvd" ? "steel" : finish;

  const brushedMat = metal(finish, "brushed");
  const polishedMat = metal(finish, "polished");
  const toolBezel = bezel === "tachymeter" || bezel === "bidirectional-24h" || bezel === "unidirectional-120";
  const root = new THREE.Group();
  const watch = new THREE.Group();
  root.add(watch);
  // Each part records how far it sits along the case axis (dz) and sideways (dy) when the hero pulls the watch apart.
  const put = (dz: number, dy: number, ...objs: THREE.Object3D[]) => {
    for (const o of objs) {
      o.userData.explode = { dz, dy };
      watch.add(o);
    }
  };

  // Case middle: flat brushed flank, rounded under-chamfer, lugs and crown merged so the case is one body.
  const midProfile = filletProfile(
    [
      [0.001, -0.3],
      [R * 0.8, -0.3],
      [R * 0.95, -0.25],
      [R * 0.995, -0.12],
      [R, 0.0],
      [R, 0.1],
      [R * 0.97, 0.12],
    ],
    0.05,
    5,
  );
  const crownGeo = new THREE.LatheGeometry(
    filletProfile(
      [
        [0.001, -0.05],
        [0.14, -0.05],
        [0.175, 0.04],
        [0.175, 0.3],
        [0.14, 0.34],
        [0.001, 0.34],
      ],
      0.025,
      3,
    ),
    48,
  );
  crownGeo.rotateZ(-Math.PI / 2);
  crownGeo.translate(R - 0.04, 0, -0.02);
  const caseGeos: THREE.BufferGeometry[] = [latheZ(midProfile), crownGeo];
  const lugT = 0.3;
  for (const sx of [-1, 1])
    for (const sy of [-1, 1] as const) {
      const g = lugGeometry(R, lugT, sy);
      g.translate(sx * (lugW / 2 + lugT / 2), 0, 0);
      caseGeos.push(g);
    }
  put(-1.8, 0, new THREE.Mesh(mergeGeos(caseGeos), brushedMat));

  // Bezel: polished, chamfered, with a dark ceramic insert on the tool bezels and fluting on the dive and faceted kinds.
  const ring = latheZ(
    filletProfile(
      [
        [R * 1.0, 0.09],
        [R * 1.0, 0.14],
        [R * 0.95, 0.228],
        [R * 0.85, 0.232],
        [R * 0.82, 0.2],
        [R * 0.82, 0.09],
      ],
      0.035,
      5,
    ),
  );
  put(2.2, 0, new THREE.Mesh(ring, polishedMat));
  const flutes = bezel === "faceted" ? 48 : bezel === "unidirectional-120" ? 120 : 0;
  if (flutes > 0) {
    const geo = new THREE.BoxGeometry(R * (bezel === "faceted" ? 0.05 : 0.022), 0.03, 0.07);
    const inst = new THREE.InstancedMesh(geo, brushedMat, flutes);
    const m = new THREE.Matrix4();
    for (let i = 0; i < flutes; i++) {
      const a = (i / flutes) * Math.PI * 2;
      m.makeRotationZ(-a).setPosition(Math.sin(a) * R * 1.0, Math.cos(a) * R * 1.0, 0.115);
      inst.setMatrixAt(i, m);
    }
    put(2.2, 0, inst);
  }
  if (toolBezel) {
    const insert = latheZ(
      filletProfile(
        [
          [R * 0.84, 0.226],
          [R * 0.86, 0.246],
          [R * 0.95, 0.248],
          [R * 0.965, 0.228],
        ],
        0.012,
        3,
      ),
    );
    const ceramic = new THREE.MeshPhysicalMaterial({ color: "#14171c", roughness: 0.22, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.05 });
    put(2.2, 0, new THREE.Mesh(insert, ceramic));
    if (bezel === "tachymeter" || bezel === "bidirectional-24h") {
      put(2.2, 0, bezelRing(bezel === "tachymeter" ? "tachymeter" : "gmt24", R, 0.2495));
    } else {
      const count = bezel === "unidirectional-120" ? 60 : 48;
      const tick = new THREE.InstancedMesh(new THREE.BoxGeometry(R * 0.02, R * 0.06, 0.006), matte("#e8e4c8", 0.5), count);
      const m = new THREE.Matrix4();
      for (let i = 0; i < count; i++) {
        const a = (i / count) * Math.PI * 2;
        const big = i % 5 === 0;
        const sc = new THREE.Matrix4().makeScale(big ? 1.6 : 1, big ? 1.5 : 1, 1);
        m.makeRotationZ(-a).setPosition(Math.sin(a) * R * 0.9, Math.cos(a) * R * 0.9, 0.2495).multiply(sc);
        tick.setMatrixAt(i, m);
      }
      put(2.2, 0, tick);
    }
  }

  // Dial with a soft sunburst vignette, minute track, applied indices.
  const dialMat = matte(dialColor, 0.5);
  dialMat.side = THREE.FrontSide;
  dialMat.map = sunburst();
  const dial = new THREE.Mesh(new THREE.CircleGeometry(R * 0.82, SEG), dialMat);
  dial.position.z = 0.1;
  put(-0.6, 0, dial);
  const markMat = lightDial ? matte("#262a31", 0.45) : lume();
  const track: THREE.BufferGeometry[] = [];
  const tickGeo = new THREE.PlaneGeometry(R * 0.012, R * 0.04);
  for (let i = 0; i < 60; i++) {
    if (i % 5 === 0) continue;
    const a = (i / 60) * Math.PI * 2;
    track.push(tickGeo.clone().applyMatrix4(new THREE.Matrix4().makeRotationZ(-a).setPosition(Math.sin(a) * R * 0.77, Math.cos(a) * R * 0.77, 0.1015)));
  }
  tickGeo.dispose();
  put(0.4, 0, new THREE.Mesh(mergeGeos(track), markMat));
  const { metalGeo, lumeGeo } = indices(idx, R, comp === "date" ? new Set([3]) : new Set());
  const indexMat = metal(accent, "polished");
  put(0.4, 0, new THREE.Mesh(metalGeo, indexMat));
  put(0.4, 0, new THREE.Mesh(lumeGeo, lightDial ? matte("#1c1f25", 0.5) : lume()));

  // Sapphire crystal: a shallow dome.
  const dome: THREE.Vector2[] = [];
  const rc = R * 0.84;
  for (let i = 0; i <= 24; i++) {
    const r = rc * (1 - i / 24);
    dome.push(new THREE.Vector2(r, 0.215 + 0.075 * (1 - (r / rc) * (r / rc))));
  }
  put(3.4, 0, new THREE.Mesh(latheZ(dome, 96), glass()));

  // Hands
  const handMat = lightDial
    ? new THREE.MeshPhysicalMaterial({ color: "#2a3347", metalness: 0.9, roughness: 0.2, clearcoat: 0.6 })
    : metal(accent, "polished");
  const pivot = new THREE.Group();
  pivot.position.z = 0.118;
  put(1.5, 0, pivot);
  const hour = new THREE.Group();
  const minute = new THREE.Group();
  const second = new THREE.Group();
  const inlay = lightDial ? null : lume();
  hour.add(hand(hands, R * 0.5, R * 0.07, handMat, inlay));
  minute.add(hand(hands, R * 0.76, R * 0.055, handMat, inlay));
  minute.position.z = 0.024;
  second.position.z = 0.048;
  const secMat = new THREE.MeshStandardMaterial({ color: "#e4571e", emissive: "#8a2c0a", emissiveIntensity: 0.4, metalness: 0.2, roughness: 0.35 });
  const secShape = new THREE.Shape();
  secShape.moveTo(-0.014, -R * 0.22);
  secShape.lineTo(0.014, -R * 0.22);
  secShape.lineTo(0.009, R * 0.8);
  secShape.lineTo(-0.009, R * 0.8);
  secShape.closePath();
  second.add(new THREE.Mesh(new THREE.ExtrudeGeometry(secShape, { depth: 0.006, bevelEnabled: true, bevelSize: 0.003, bevelThickness: 0.003, bevelSegments: 1 }), secMat));
  const counter = new THREE.Mesh(new THREE.CylinderGeometry(R * 0.04, R * 0.04, 0.012, 24).rotateX(Math.PI / 2), secMat);
  counter.position.y = -R * 0.2;
  second.add(counter);
  pivot.add(hour, minute, second);
  const extra = addComplication(comp, { R, params, dialColor, lightDial, dialMat, polishedMat, handMat, pivot, put });
  second.visible = !extra.hideSeconds;
  const gmt = comp === "gmt" ? gmtHand(R) : null;
  if (gmt) pivot.add(gmt.group);
  const cap = new THREE.Mesh(new THREE.SphereGeometry(R * 0.04, 24, 12), polishedMat);
  cap.scale.z = 0.7;
  cap.position.z = 0.062;
  pivot.add(cap);

  // Strap: both halves leave from between the lugs and curl back under the wrist.
  const strapKey = options.strap ?? "black-leather";
  const bracelet = strapKey.includes("bracelet");
  const wTop = lugW - 0.05;
  const width = (u: number) => wTop * (1 - 0.22 * u);
  const curl: [number, number] = [0.06, 0.1];
  const lens: [number, number] = bracelet ? [3.9, 3.9] : [3.7, 4.4];
  const y0 = R * 0.84;
  if (bracelet) {
    const brM = metal(strapKey.startsWith("titanium") ? "titanium" : "steel", "brushed");
    const plM = metal(strapKey.startsWith("titanium") ? "titanium" : "steel", "polished");
    for (const dir of [1, -1] as const) put(-3, dir * 1.1, ...braceletLinks(strapSpine(dir * y0, -0.12, dir, lens[dir === 1 ? 0 : 1], curl, width, 0.15), wTop, plM, brM));
  } else {
    const base = strapMaterial(strapKey);
    const isRubber = strapKey === "rubber";
    const mat = base as THREE.MeshPhysicalMaterial;
    const thick = isRubber ? 0.2 : 0.14;
    if (!isRubber) {
      const tex = patternTexture("leather", [0.9, 0.9]);
      mat.bumpMap = tex;
      mat.bumpScale = 0.7;
    }
    const thread = matte(darker(optionColor(strapKey), 2.2), 0.8);
    for (const dir of [1, -1] as const) {
      const frames = strapSpine(dir * y0, -0.12 - thick / 2, dir, lens[dir === 1 ? 0 : 1], curl, width, thick);
      put(-3, dir * 1.1, new THREE.Mesh(sweep(frames, { corner: 5, tip: 0.04 }), mat));
      if (!isRubber) put(-3, dir * 1.1, stitchStrip(frames, thread, 0.1, 0.06, 0.94));
      if (dir === -1) {
        // adjustment holes along the tail half
        const holeGeo = new THREE.CircleGeometry(0.05, 14);
        const holes = new THREE.InstancedMesh(holeGeo, new THREE.MeshBasicMaterial({ color: "#0b0a09" }), 6);
        const m = new THREE.Matrix4();
        for (let i = 0; i < 6; i++) {
          const f = frames[Math.floor(((2.1 + i * 0.3) / lens[1]) * (frames.length - 1))] as StripFrame;
          const q = f.p.clone().addScaledVector(f.n, thick / 2 + 0.003);
          m.makeBasis(f.w, f.t, f.n).setPosition(q);
          holes.setMatrixAt(i, m);
        }
        put(-3, dir * 1.1, holes);
      }
    }
  }
  // Tilt so the lugs read in 3/4 view at rest
  root.rotation.y = -0.5;
  root.rotation.x = 0.12;

  const setTime = (d: Date) => {
    const ms = d.getMilliseconds();
    const s = d.getSeconds() + ms / 1000;
    const m = d.getMinutes() + s / 60;
    const h = (d.getHours() % 12) + m / 60;
    second.rotation.z = -(s / 60) * Math.PI * 2;
    minute.rotation.z = -(m / 60) * Math.PI * 2;
    hour.rotation.z = -(h / 12) * Math.PI * 2;
    gmt?.update(d);
    extra.update(d);
  };
  setTime(new Date());
  return { group: root, setTime };
}
