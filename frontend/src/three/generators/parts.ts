import * as THREE from "three";

export function roundedShape(w: number, h: number, r: number): THREE.Shape {
  const s = new THREE.Shape();
  const x = w / 2;
  const y = h / 2;
  r = Math.min(r, x, y);
  s.moveTo(-x + r, -y);
  s.lineTo(x - r, -y);
  s.absarc(x - r, -y + r, r, -Math.PI / 2, 0, false);
  s.lineTo(x, y - r);
  s.absarc(x - r, y - r, r, 0, Math.PI / 2, false);
  s.lineTo(-x + r, y);
  s.absarc(-x + r, y - r, r, Math.PI / 2, Math.PI, false);
  s.lineTo(-x, -y + r);
  s.absarc(-x + r, -y + r, r, Math.PI, Math.PI * 1.5, false);
  return s;
}

/** Rounded rectangle slab with soft bevelled edges; outer size w x h, total thickness `depth`, centred on the origin. */
export function slab(w: number, h: number, r: number, depth: number, bevel: number, segments = 5, curve = 14): THREE.ExtrudeGeometry {
  const inner = Math.max(depth - 2 * bevel, 0.001);
  const geo = new THREE.ExtrudeGeometry(roundedShape(w - 2 * bevel, h - 2 * bevel, Math.max(r - bevel, 0.01)), {
    depth: inner,
    bevelEnabled: true,
    bevelSize: bevel,
    bevelThickness: bevel,
    bevelSegments: segments,
    curveSegments: curve,
  });
  geo.translate(0, 0, -inner / 2);
  return geo;
}

/** Right-handed frame: local x -> a, local y -> b, local z -> a x b. */
export function frame(a: THREE.Vector3, b: THREE.Vector3): THREE.Matrix4 {
  return new THREE.Matrix4().makeBasis(a, b, new THREE.Vector3().crossVectors(a, b));
}

/** Small dashes along a closed or open polyline in the xy plane, sitting at height z. */
export function stitchPolyline(points: THREE.Vector2[], z: number, mat: THREE.Material, opts: { step?: number; len?: number; size?: number; closed?: boolean } = {}): THREE.InstancedMesh {
  const step = opts.step ?? 0.09;
  const len = opts.len ?? 0.055;
  const size = opts.size ?? 0.014;
  const pts = opts.closed === false ? points : [...points, points[0] as THREE.Vector2];
  const curve = new THREE.CatmullRomCurve3(
    pts.map((p) => new THREE.Vector3(p.x, p.y, 0)),
    false,
    "catmullrom",
    0,
  );
  const total = curve.getLength();
  const n = Math.max(2, Math.floor(total / step));
  const mesh = new THREE.InstancedMesh(new THREE.CapsuleGeometry(size, len, 2, 6).rotateZ(Math.PI / 2), mat, n);
  const m = new THREE.Matrix4();
  for (let i = 0; i < n; i++) {
    const u = i / n;
    const p = curve.getPointAt(u);
    const t = curve.getTangentAt(u);
    m.makeRotationZ(Math.atan2(t.y, t.x));
    m.setPosition(p.x, p.y, z);
    mesh.setMatrixAt(i, m);
  }
  mesh.instanceMatrix.needsUpdate = true;
  return mesh;
}

/** Procedural greyscale texture for bump or colour maps. */
export function patternTexture(kind: "leather" | "twill" | "wood" | "canvas", repeat: [number, number] = [1, 1]): THREE.CanvasTexture {
  const size = 256;
  const c = document.createElement("canvas");
  c.width = c.height = size;
  const g = c.getContext("2d");
  if (g) {
    let seed = 7;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    g.fillStyle = kind === "wood" ? "#d8d8d8" : "#808080";
    g.fillRect(0, 0, size, size);
    if (kind === "leather") {
      for (let i = 0; i < 2600; i++) {
        const v = 100 + rnd() * 60;
        g.fillStyle = `rgb(${v},${v},${v})`;
        g.beginPath();
        g.arc(rnd() * size, rnd() * size, 1 + rnd() * 2.2, 0, Math.PI * 2);
        g.fill();
      }
    } else if (kind === "twill") {
      // 2/2 diagonal twill: rounded yarn ridges, brighter where the warp rides over the weft.
      const img = g.getImageData(0, 0, size, size);
      const cell = 8;
      for (let y = 0; y < size; y++) {
        for (let x = 0; x < size; x++) {
          const cx = Math.floor(x / cell);
          const cy = Math.floor(y / cell);
          const over = (cx + cy) % 4 < 2;
          const fx = (x % cell) / cell;
          const fy = (y % cell) / cell;
          const ridge = over ? Math.sin(fy * Math.PI) : Math.sin(fx * Math.PI) * 0.7;
          const v = Math.floor(70 + ridge * 150 + (over ? 20 : 0));
          const k = (y * size + x) * 4;
          img.data[k] = img.data[k + 1] = img.data[k + 2] = v;
          img.data[k + 3] = 255;
        }
      }
      g.putImageData(img, 0, 0);
    } else if (kind === "canvas") {
      for (let y = 0; y < size; y += 4) {
        g.fillStyle = y % 8 === 0 ? "#9a9a9a" : "#767676";
        g.fillRect(0, y, size, 2);
      }
      for (let x = 0; x < size; x += 4) {
        g.fillStyle = x % 8 === 0 ? "rgba(160,160,160,.55)" : "rgba(110,110,110,.55)";
        g.fillRect(x, 0, 2, size);
      }
    } else {
      for (let i = 0; i < 70; i++) {
        const y = rnd() * size;
        const v = 175 + rnd() * 60;
        g.strokeStyle = `rgba(${v - 70},${v - 90},${v - 120},0.5)`;
        g.lineWidth = 0.6 + rnd() * 1.6;
        g.beginPath();
        g.moveTo(0, y);
        g.bezierCurveTo(size * 0.3, y + rnd() * 10 - 5, size * 0.6, y + rnd() * 10 - 5, size, y + rnd() * 8 - 4);
        g.stroke();
      }
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(...repeat);
  return t;
}

/** Rounds every interior corner of a polyline with a quadratic arc, so a lathe of it shades smoothly yet keeps crisp chamfers. */
export function filletProfile(pts: [number, number][], r: number, steps = 5): THREE.Vector2[] {
  const out: THREE.Vector2[] = [];
  const v = pts.map(([x, y]) => new THREE.Vector2(x, y));
  out.push(v[0] as THREE.Vector2);
  for (let i = 1; i < v.length - 1; i++) {
    const p = v[i] as THREE.Vector2;
    const a = v[i - 1] as THREE.Vector2;
    const b = v[i + 1] as THREE.Vector2;
    const ra = Math.min(r, a.distanceTo(p) * 0.45);
    const rb = Math.min(r, b.distanceTo(p) * 0.45);
    const p0 = p.clone().add(a.clone().sub(p).normalize().multiplyScalar(ra));
    const p1 = p.clone().add(b.clone().sub(p).normalize().multiplyScalar(rb));
    for (let k = 0; k <= steps; k++) {
      const t = k / steps;
      out.push(new THREE.Vector2((1 - t) * (1 - t) * p0.x + 2 * t * (1 - t) * p.x + t * t * p1.x, (1 - t) * (1 - t) * p0.y + 2 * t * (1 - t) * p.y + t * t * p1.y));
    }
  }
  out.push(v[v.length - 1] as THREE.Vector2);
  return out;
}

/** Concatenates geometries (any mix of indexed and not) into one non-indexed geometry so a material costs a single draw call. */
export function mergeGeos(list: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const pos: number[] = [];
  const nor: number[] = [];
  const uv: number[] = [];
  for (const src of list) {
    const g = src.index ? src.toNonIndexed() : src;
    for (const v of g.getAttribute("position").array) pos.push(v);
    for (const v of g.getAttribute("normal").array) nor.push(v);
    const u = g.getAttribute("uv");
    if (u) for (const v of u.array) uv.push(v);
    else for (let i = 0; i < g.getAttribute("position").count; i++) uv.push(0, 0);
    if (g !== src) g.dispose();
    src.dispose();
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  out.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
  out.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  return out;
}

export type StripFrame = { p: THREE.Vector3; n: THREE.Vector3; w: THREE.Vector3; t: THREE.Vector3; hw: number; ht: number; s: number };

/** A curved path leaving the case: starts at (0, y0, z0) heading away along dir*y, curling back under the wrist. */
export function strapSpine(y0: number, z0: number, dir: 1 | -1, length: number, curl: [number, number], width: (u: number) => number, thick: number, count = 60): StripFrame[] {
  const out: StripFrame[] = [];
  const p = new THREE.Vector3(0, y0, z0);
  const ds = length / count;
  let s = 0;
  for (let i = 0; i <= count; i++) {
    const th = curl[0] * s + curl[1] * s * s;
    const t = new THREE.Vector3(0, dir * Math.cos(th), -Math.sin(th));
    const n = new THREE.Vector3(0, dir * Math.sin(th), Math.cos(th));
    out.push({ p: p.clone(), n, w: new THREE.Vector3(1, 0, 0), t, hw: width(i / count) / 2, ht: thick / 2, s });
    p.addScaledVector(t, ds);
    s += ds;
  }
  return out;
}

/** Rounded-rectangle section swept along frames, closing in a rounded tip; UVs are in world units so textures keep their scale. */
export function sweep(frames: StripFrame[], opts: { corner?: number; tip?: number; tipStart?: number } = {}): THREE.BufferGeometry {
  const corner = opts.corner ?? 5;
  const tip = opts.tip ?? 0;
  const per = corner * 4;
  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  const last = frames.length - 1;
  frames.forEach((f, i) => {
    let hw = f.hw;
    let ht = f.ht;
    const u = i / last;
    if (tip > 0 && u > 1 - tip) {
      const s = (u - (1 - tip)) / tip;
      hw *= Math.sqrt(Math.max(1 - s * s, 0.0004));
      ht *= 1 - 0.5 * s * s;
    }
    const cr = Math.min(ht * 0.95, hw * 0.9);
    const cs: [number, number][] = [
      [hw - cr, ht - cr],
      [-(hw - cr), ht - cr],
      [-(hw - cr), -(ht - cr)],
      [hw - cr, -(ht - cr)],
    ];
    let perim = 0;
    let prev: THREE.Vector3 | null = null;
    for (let c = 0; c < 4; c++) {
      const [cw, cn] = cs[c] as [number, number];
      for (let k = 0; k < corner; k++) {
        const ang = (c * Math.PI) / 2 + (k / (corner - 1)) * (Math.PI / 2);
        const ww = cw + Math.cos(ang) * cr;
        const nn = cn + Math.sin(ang) * cr;
        const q = new THREE.Vector3().copy(f.p).addScaledVector(f.w, ww).addScaledVector(f.n, nn);
        if (prev) perim += q.distanceTo(prev);
        prev = q;
        pos.push(q.x, q.y, q.z);
        uv.push(f.s, perim);
      }
    }
  });
  const f0 = frames[0] as StripFrame;
  const flip = new THREE.Vector3().crossVectors(f0.t, f0.n).dot(f0.w) < 0;
  for (let i = 0; i < last; i++)
    for (let j = 0; j < per; j++) {
      const a = i * per + j;
      const b = i * per + ((j + 1) % per);
      if (flip) idx.push(a, b, a + per, b, b + per, a + per);
      else idx.push(a, a + per, b, b, a + per, b + per);
    }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}

/** Instanced stitch dashes along both edges of a strip, offset in from the edge and lifted on the top face. */
export function stitchStrip(frames: StripFrame[], mat: THREE.Material, inset = 0.1, from = 0, to = 1, step = 0.1): THREE.InstancedMesh {
  const dash = new THREE.CapsuleGeometry(0.011, 0.05, 2, 5);
  const a = Math.floor(from * (frames.length - 1));
  const b = Math.floor(to * (frames.length - 1));
  const total = (frames[b] as StripFrame).s - (frames[a] as StripFrame).s;
  const n = Math.max(2, Math.floor(total / step));
  const mesh = new THREE.InstancedMesh(dash, mat, n * 2);
  const m = new THREE.Matrix4();
  let k = 0;
  for (let i = 0; i < n; i++) {
    const s = (frames[a] as StripFrame).s + (i + 0.5) * (total / n);
    const fi = Math.min(frames.length - 1, a + Math.round(((s - (frames[a] as StripFrame).s) / total) * (b - a)));
    const f = frames[fi] as StripFrame;
    const taper = f.hw - inset;
    for (const side of [-1, 1]) {
      const p = f.p.clone().addScaledVector(f.w, side * taper).addScaledVector(f.n, f.ht + 0.004);
      // capsule axis is y -> tangent, x -> width, z -> normal
      m.makeBasis(f.w.clone(), f.t.clone(), f.n.clone()).setPosition(p);
      mesh.setMatrixAt(k++, m);
    }
  }
  mesh.count = k;
  mesh.instanceMatrix.needsUpdate = true;
  return mesh;
}

export function sampleFrames(frames: StripFrame[], s: number): { p: THREE.Vector3; t: THREE.Vector3; n: THREE.Vector3; u: number } {
  const total = (frames[frames.length - 1] as StripFrame).s;
  const f = (Math.min(Math.max(s, 0), total) / total) * (frames.length - 1);
  const i = Math.min(Math.floor(f), frames.length - 2);
  const k = f - i;
  const a = frames[i] as StripFrame;
  const b = frames[i + 1] as StripFrame;
  return { p: a.p.clone().lerp(b.p, k), t: a.t.clone().lerp(b.t, k).normalize(), n: a.n.clone().lerp(b.n, k).normalize(), u: s / total };
}

/**
 * Three-row bracelet along a path: polished centre links, brushed outer links offset by half a pitch,
 * and a backing strip so the joints read as a hinged chain. Two merged meshes (one per finish).
 */
export function braceletLinks(frames: StripFrame[], W: number, polishedMat: THREE.Material, brushedMat: THREE.Material, pitch = 0.4, from = 0.3): THREE.Mesh[] {
  const total = (frames[frames.length - 1] as StripFrame).s;
  const thick = 0.17;
  // Rounded, domed links with a visible gap between them read as a hinged chain rather than a tyre tread.
  const center = slab(pitch * 0.8, W * 0.42, Math.min(pitch * 0.4, W * 0.21), thick * 1.1, 0.07, 4, 8);
  const outer = slab(pitch * 0.8, W * 0.27, Math.min(pitch * 0.4, W * 0.135), thick * 0.95, 0.06, 4, 8);
  const polished: THREE.BufferGeometry[] = [];
  const brushed: THREE.BufferGeometry[] = [];
  const place = (base: THREE.BufferGeometry, s: number, off: number, into: THREE.BufferGeometry[]) => {
    const { p, t, n, u } = sampleFrames(frames, s);
    const taper = 1 - 0.18 * u;
    const b = new THREE.Vector3().crossVectors(n, t);
    const m = frame(t, b).setPosition(p.x, p.y, p.z).multiply(new THREE.Matrix4().makeTranslation(0, off * W * taper, 0)).multiply(new THREE.Matrix4().makeScale(1, taper, 1));
    into.push(base.clone().applyMatrix4(m));
  };
  const n = Math.floor((total - from - 0.1) / pitch);
  for (let i = 0; i < n; i++) {
    const s = from + (i + 0.5) * pitch;
    place(center, s, 0, polished);
    for (const o of [-0.365, 0.365]) place(outer, s + pitch / 2, o, brushed);
  }
  center.dispose();
  outer.dispose();
  const back = frames.map((f) => ({ ...f, hw: f.hw * 0.92 * (1 - 0.18 * (f.s / total)), ht: 0.05, p: f.p.clone().addScaledVector(f.n, -0.04) }));
  brushed.push(sweep(back, { corner: 3 }));
  return [new THREE.Mesh(mergeGeos(polished), polishedMat), new THREE.Mesh(mergeGeos(brushed), brushedMat)];
}

/** Frames around an elliptical wrist loop (axis z), from angle a0 to a1; w runs across the strap width. */
export function loopFrames(rx: number, ry: number, a0: number, a1: number, width: (u: number) => number, thick: number, radial = 0, count = 220): StripFrame[] {
  const out: StripFrame[] = [];
  let s = 0;
  let prev: THREE.Vector3 | null = null;
  for (let i = 0; i <= count; i++) {
    const a = a0 + (i / count) * (a1 - a0);
    const n = new THREE.Vector3(ry * Math.cos(a), rx * Math.sin(a), 0).normalize();
    const t = new THREE.Vector3(-rx * Math.sin(a), ry * Math.cos(a), 0).normalize();
    const p = new THREE.Vector3(rx * Math.cos(a), ry * Math.sin(a), 0).addScaledVector(n, radial);
    if (prev) s += p.distanceTo(prev);
    prev = p;
    out.push({ p, n, t, w: new THREE.Vector3(0, 0, -1), hw: width(i / count) / 2, ht: thick / 2, s });
  }
  return out;
}
