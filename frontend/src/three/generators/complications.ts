import * as THREE from "three";
import { mergeGeos, slab } from "@/three/generators/parts";

const TAU = Math.PI * 2;
/** The `--signal` token, read once from the document; the fallback only applies where there is no DOM (tests). */
const SIGNAL = (typeof document !== "undefined" && getComputedStyle(document.documentElement).getPropertyValue("--signal").trim()) || "#e4571e";

export type CompCtx = {
  R: number;
  params: Record<string, unknown>;
  dialColor: string;
  lightDial: boolean;
  dialMat: THREE.Material;
  polishedMat: THREE.Material;
  handMat: THREE.Material;
  /** Hand pivot (the main hands live here). */
  pivot: THREE.Group;
  /** Adds parts to the exploded-view stack: dz along the case axis, dy sideways. */
  put: (dz: number, dy: number, ...objs: THREE.Object3D[]) => void;
};

export type CompResult = {
  /** Hour positions (0 = 12 o'clock, 3 = 3 o'clock) whose applied index the complication replaces. */
  skipIndex: Set<number>;
  hideSeconds: boolean;
  update: (d: Date) => void;
};

function makeCanvas(size: number): [HTMLCanvasElement, CanvasRenderingContext2D | null] {
  const c = document.createElement("canvas");
  c.width = c.height = size;
  return [c, c.getContext("2d")];
}

function tex(c: HTMLCanvasElement): THREE.CanvasTexture {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

function darker(color: string, k: number): string {
  return new THREE.Color(color).multiplyScalar(k).getStyle();
}

type Face = { ticks: number; major: number; labels: [number, string][] };
const FACES: Record<string, Face> = {
  sec60: { ticks: 60, major: 5, labels: [[0, "60"], [1 / 3, "20"], [2 / 3, "40"]] },
  min30: { ticks: 30, major: 5, labels: [[0, "30"], [1 / 3, "10"], [2 / 3, "20"]] },
  hr12: { ticks: 12, major: 3, labels: [[0, "12"], [0.25, "3"], [0.5, "6"], [0.75, "9"]] },
};

/** A sunken subdial face: engraved grooves, an inner shadow toward the rim, ticks and numerals. */
function subdialFace(base: string, ink: string, f: Face): THREE.CanvasTexture {
  const [c, g] = makeCanvas(256);
  if (g) {
    g.fillStyle = base;
    g.fillRect(0, 0, 256, 256);
    for (let r = 10; r < 128; r += 4) {
      g.strokeStyle = (r / 4) % 2 ? "rgba(255,255,255,0.06)" : "rgba(0,0,0,0.08)";
      g.beginPath();
      g.arc(128, 128, r, 0, TAU);
      g.stroke();
    }
    const gr = g.createRadialGradient(128, 128, 84, 128, 128, 130);
    gr.addColorStop(0, "rgba(0,0,0,0)");
    gr.addColorStop(1, "rgba(0,0,0,0.5)");
    g.fillStyle = gr;
    g.fillRect(0, 0, 256, 256);
    g.strokeStyle = ink;
    for (let i = 0; i < f.ticks; i++) {
      const a = (i / f.ticks) * TAU;
      const major = i % f.major === 0;
      g.lineWidth = major ? 5 : 2.5;
      g.beginPath();
      g.moveTo(128 + Math.sin(a) * (major ? 94 : 102), 128 - Math.cos(a) * (major ? 94 : 102));
      g.lineTo(128 + Math.sin(a) * 118, 128 - Math.cos(a) * 118);
      g.stroke();
    }
    g.fillStyle = ink;
    g.font = "bold 44px 'Helvetica Neue', Arial, sans-serif";
    g.textAlign = "center";
    g.textBaseline = "middle";
    for (const [p, t] of f.labels) {
      const a = p * TAU;
      g.fillText(t, 128 + Math.sin(a) * 56, 128 - Math.cos(a) * 56);
    }
  }
  return tex(c);
}

function miniHand(len: number, rad: number, mat: THREE.Material): THREE.Mesh {
  const w = rad * 0.075;
  const s = new THREE.Shape();
  s.moveTo(-w, -len * 0.2);
  s.lineTo(w, -len * 0.2);
  s.lineTo(w * 0.35, len * 0.92);
  s.lineTo(0, len);
  s.lineTo(-w * 0.35, len * 0.92);
  s.closePath();
  return new THREE.Mesh(new THREE.ExtrudeGeometry(s, { depth: 0.004, bevelEnabled: false }), mat);
}

/** Tachymeter (60..500) or 24-hour numerals as one transparent ring that lies on the ceramic bezel insert. */
export function bezelRing(kind: "tachymeter" | "gmt24", R: number, z: number): THREE.Mesh {
  const outer = R * 0.96;
  const inner = R * 0.84;
  const [c, g] = makeCanvas(1024);
  if (g) {
    const k = 512 / outer;
    const mid = ((inner + outer) / 2 + 0.012 * R) * k;
    g.textAlign = "center";
    g.textBaseline = "middle";
    // Opaque band so the scale reads the same under any reflection; the 24h scale is two-tone (night half blue).
    const band = (a0: number, a1: number, color: string) => {
      g.strokeStyle = color;
      g.lineWidth = (outer - inner) * k + 2;
      g.beginPath();
      g.arc(512, 512, ((outer + inner) / 2) * k, a0 - Math.PI / 2, a1 - Math.PI / 2);
      g.stroke();
    };
    if (kind === "tachymeter") band(0, TAU, "#15171c");
    else {
      band(0, TAU, "#15171c");
      band(-TAU / 4, TAU / 4, "#1f2f66");
    }
    const place = (frac: number, text: string, rad: number, size: number, color: string) => {
      g.save();
      g.translate(512, 512);
      g.rotate(frac * TAU);
      g.translate(0, -rad);
      g.fillStyle = color;
      g.font = `bold ${size}px 'Helvetica Neue', Arial, sans-serif`;
      g.fillText(text, 0, 0);
      g.restore();
    };
    if (kind === "tachymeter") {
      const vals = [60, 65, 70, 80, 90, 100, 110, 120, 130, 140, 160, 180, 200, 250, 300, 400, 500];
      for (const v of vals) {
        const frac = 60 / v;
        place(frac, String(v), mid, v >= 400 ? 40 : 48, "#e8e4c8");
        const a = frac * TAU;
        g.strokeStyle = "#e8e4c8";
        g.lineWidth = 3;
        g.beginPath();
        g.moveTo(512 + Math.sin(a) * (outer * 0.985 * k), 512 - Math.cos(a) * (outer * 0.985 * k));
        g.lineTo(512 + Math.sin(a) * (outer * 0.94 * k), 512 - Math.cos(a) * (outer * 0.94 * k));
        g.stroke();
      }
    } else {
      for (let h = 1; h <= 24; h++) {
        const frac = h / 24;
        const night = h <= 6 || h > 18;
        const color = night ? "#7f9bd8" : "#e8e4c8";
        if (h % 2 === 0) place(frac, String(h), mid, 52, color);
        else {
          const a = frac * TAU;
          g.fillStyle = color;
          g.beginPath();
          g.arc(512 + Math.sin(a) * mid, 512 - Math.cos(a) * mid, 9, 0, TAU);
          g.fill();
        }
      }
    }
  }
  const m = new THREE.MeshBasicMaterial({ map: tex(c), transparent: true, depthWrite: false, toneMapped: false });
  const mesh = new THREE.Mesh(new THREE.RingGeometry(inner, outer, 128), m);
  mesh.position.z = z;
  return mesh;
}

/** Two pushers flanking the crown, as one merged polished mesh. */
function pushers(R: number, mat: THREE.Material): THREE.Mesh {
  const geos: THREE.BufferGeometry[] = [];
  for (const sy of [-1, 1]) {
    const phi = (sy * 32 * Math.PI) / 180;
    const dir = new THREE.Vector2(Math.cos(phi), Math.sin(phi));
    const part = (r0: number, r1: number, radius: number) => {
      const g = new THREE.CylinderGeometry(radius, radius, r1 - r0, 24);
      g.rotateZ(phi - Math.PI / 2);
      g.translate(dir.x * (r0 + r1) / 2, dir.y * (r0 + r1) / 2, -0.02);
      return g;
    };
    geos.push(part(R * 0.9, R + 0.2, 0.075), part(R + 0.16, R + 0.34, 0.12), part(R + 0.02, R + 0.1, 0.1));
  }
  return new THREE.Mesh(mergeGeos(geos), mat);
}

function moonTexture(): THREE.CanvasTexture {
  const [c, g] = makeCanvas(256);
  if (g) {
    const gr = g.createRadialGradient(100, 96, 10, 128, 128, 128);
    gr.addColorStop(0, "#ffffff");
    gr.addColorStop(1, "#b9b9b9");
    g.fillStyle = gr;
    g.fillRect(0, 0, 256, 256);
    g.fillStyle = "rgba(0,0,0,0.16)";
    for (const [x, y, r] of [[90, 100, 26], [160, 80, 16], [150, 160, 32], [80, 170, 14], [190, 130, 10]] as const) {
      g.beginPath();
      g.arc(x, y, r, 0, TAU);
      g.fill();
    }
  }
  return tex(c);
}

function skyTexture(): THREE.CanvasTexture {
  const [c, g] = makeCanvas(256);
  if (g) {
    const gr = g.createLinearGradient(0, 0, 0, 256);
    gr.addColorStop(0, "#1b2a63");
    gr.addColorStop(1, "#070c24");
    g.fillStyle = gr;
    g.fillRect(0, 0, 256, 256);
    g.fillStyle = "#f3efd8";
    for (const [x, y, r] of [[40, 60, 3.5], [200, 46, 3], [210, 120, 4], [60, 120, 2.5], [120, 30, 3], [170, 90, 2.5], [30, 160, 3], [226, 170, 2.5]] as const) {
      g.beginPath();
      g.arc(x, y, r, 0, TAU);
      g.fill();
    }
    const v = g.createRadialGradient(128, 128, 96, 128, 128, 130);
    v.addColorStop(0, "rgba(0,0,0,0)");
    v.addColorStop(1, "rgba(0,0,0,0.55)");
    g.fillStyle = v;
    g.fillRect(0, 0, 256, 256);
  }
  return tex(c);
}

function dateTexture(day: number, dark: boolean): { t: THREE.CanvasTexture; draw: (n: number) => void } {
  const [c, g] = makeCanvas(128);
  const t = tex(c);
  const draw = (n: number) => {
    if (!g) return;
    g.fillStyle = dark ? "#15181d" : "#f4f1e8";
    g.fillRect(0, 0, 128, 128);
    g.fillStyle = dark ? "#f4f1e8" : "#15181d";
    g.font = "bold 84px 'Helvetica Neue', Arial, sans-serif";
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.fillText(String(n), 64, 70);
    t.needsUpdate = true;
  };
  draw(day);
  return { t, draw };
}

export function addComplication(kind: string, ctx: CompCtx): CompResult {
  const { R, dialColor, lightDial, put, polishedMat, handMat } = ctx;
  const out: CompResult = { skipIndex: new Set(), hideSeconds: false, update: () => {} };
  const ink = lightDial ? "#23272e" : "#e8e4c8";
  const rimGeos: THREE.BufferGeometry[] = [];
  const updaters: ((d: Date) => void)[] = [];
  const Z = 0.1;

  const subdial = (cx: number, cy: number, rad: number, face: Face, mat: THREE.Material, running: boolean) => {
    const disc = new THREE.Mesh(
      new THREE.CircleGeometry(rad, 48),
      new THREE.MeshStandardMaterial({ map: subdialFace(darker(dialColor, lightDial ? 0.8 : 0.62), ink, face), roughness: 0.55, metalness: 0.05 }),
    );
    disc.position.set(cx, cy, Z + 0.0008);
    put(0.4, 0, disc);
    rimGeos.push(new THREE.TorusGeometry(rad * 1.02, 0.014, 8, 56).translate(cx, cy, Z + 0.004));
    rimGeos.push(new THREE.CircleGeometry(rad * 0.075, 16).translate(cx, cy, Z + 0.012));
    const h = miniHand(rad * 0.8, rad, mat);
    const pivotG = new THREE.Group();
    pivotG.position.set(cx, cy, Z + 0.007);
    pivotG.add(h);
    put(1.2, 0, pivotG);
    if (running) updaters.push((d) => (pivotG.rotation.z = -((d.getSeconds() + d.getMilliseconds() / 1000) / 60) * TAU));
  };

  if (kind === "chronograph") {
    const regs = Number(ctx.params.registers ?? 2) === 3 ? 3 : 2;
    const off = R * 0.375;
    const rad = R * 0.215;
    subdial(-off, 0, rad, FACES.sec60 as Face, handMat, true);
    subdial(off, 0, rad, FACES.min30 as Face, handMat, false);
    if (regs === 3) subdial(0, -off, rad, FACES.hr12 as Face, handMat, false);
    put(-1.8, 0, pushers(R, polishedMat as THREE.Material));
  } else if (kind === "small-seconds") {
    const sec = new THREE.MeshStandardMaterial({ color: SIGNAL, emissive: "#8a2c0a", emissiveIntensity: 0.4, metalness: 0.2, roughness: 0.35 });
    subdial(0, -R * 0.4, R * 0.2, FACES.sec60 as Face, sec, true);
    out.hideSeconds = true;
  } else if (kind === "date") {
    const cx = R * 0.6;
    const w = R * 0.3;
    const h = R * 0.2;
    const frame = new THREE.Mesh(slab(w + 0.07, h + 0.07, 0.03, 0.012, 0.003, 2, 4), polishedMat);
    frame.position.set(cx, 0, Z + 0.006);
    const { t, draw } = dateTexture(new Date().getDate(), !lightDial);
    const plate = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map: t, roughness: 0.5 }));
    plate.position.set(cx, 0, Z + 0.0125);
    put(0.4, 0, frame, plate);
    out.skipIndex.add(3);
    let last = new Date().getDate();
    updaters.push((d) => {
      if (d.getDate() !== last) {
        last = d.getDate();
        draw(last);
      }
    });
  } else if (kind === "moonphase") {
    const a = R * 0.225;
    const cy = -R * 0.36;
    const sky = new THREE.Mesh(new THREE.CircleGeometry(a, 56), new THREE.MeshStandardMaterial({ map: skyTexture(), roughness: 0.4, metalness: 0.1 }));
    sky.position.set(0, cy, Z + 0.0008);
    const tint = lightDial ? "#e3c274" : new THREE.Color(dialColor).lerp(new THREE.Color("#eef0f6"), 0.82).getStyle();
    const moon = new THREE.Mesh(new THREE.CircleGeometry(a * 0.62, 40), new THREE.MeshStandardMaterial({ map: moonTexture(), color: tint, roughness: 0.6, metalness: 0.05 }));
    moon.position.set(-a * 0.2, cy + a * 0.08, Z + 0.0016);
    // Two-hump mask in the dial colour: the bottom of the aperture, scalloped so the moon rises between the humps.
    const pts: THREE.Vector2[] = [];
    const N = 40;
    for (let i = 0; i <= N; i++) {
      const x = -a + (2 * a * i) / N;
      const yb = -Math.sqrt(Math.max(a * a - x * x, 0));
      const yt = Math.max(yb + 0.002, -0.22 * a + 0.62 * a * Math.abs(Math.sin(Math.PI * (x + a) / a)));
      pts.push(new THREE.Vector2(x, yt));
    }
    for (let i = N; i >= 0; i--) {
      const x = -a + (2 * a * i) / N;
      pts.push(new THREE.Vector2(x, -Math.sqrt(Math.max(a * a - x * x, 0))));
    }
    const maskGeo = new THREE.ShapeGeometry(new THREE.Shape(pts), 1);
    maskGeo.translate(0, cy, 0);
    const pos = maskGeo.getAttribute("position");
    const uv = maskGeo.getAttribute("uv");
    const rd = R * 0.82;
    for (let i = 0; i < pos.count; i++) uv.setXY(i, (pos.getX(i) + rd) / (2 * rd), (pos.getY(i) + rd) / (2 * rd));
    const mask = new THREE.Mesh(maskGeo, ctx.dialMat);
    mask.position.z = Z + 0.0024;
    put(0.4, 0, sky, moon, mask);
    rimGeos.push(new THREE.TorusGeometry(a * 1.03, 0.016, 8, 56).translate(0, cy, Z + 0.006));
  }

  if (rimGeos.length) put(0.8, 0, new THREE.Mesh(mergeGeos(rimGeos), polishedMat));
  out.update = (d) => updaters.forEach((u) => u(d));
  return out;
}

/** GMT: a fourth, arrow-tipped hand in the signal colour that turns once in 24 hours. */
export function gmtHand(R: number): { group: THREE.Group; update: (d: Date) => void } {
  const mat = new THREE.MeshStandardMaterial({ color: "#ff6a2a", emissive: "#a23a10", emissiveIntensity: 0.45, metalness: 0.2, roughness: 0.35 });
  const s = new THREE.Shape();
  const L = R * 0.66;
  const w = R * 0.034;
  s.moveTo(-w * 0.6, -R * 0.12);
  s.lineTo(w * 0.6, -R * 0.12);
  s.lineTo(w * 0.6, L - R * 0.17);
  s.lineTo(R * 0.085, L - R * 0.17);
  s.lineTo(0, L);
  s.lineTo(-R * 0.085, L - R * 0.17);
  s.lineTo(-w * 0.6, L - R * 0.17);
  s.closePath();
  const group = new THREE.Group();
  group.add(new THREE.Mesh(new THREE.ExtrudeGeometry(s, { depth: 0.006, bevelEnabled: true, bevelSize: 0.003, bevelThickness: 0.003, bevelSegments: 1 }), mat));
  group.position.z = 0.034;
  const update = (d: Date) => {
    const h = d.getHours() + d.getMinutes() / 60 + d.getSeconds() / 3600;
    group.rotation.z = -(h / 24) * TAU;
  };
  return { group, update };
}
