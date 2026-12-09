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
export function slab(w: number, h: number, r: number, depth: number, bevel: number, segments = 5): THREE.ExtrudeGeometry {
  const inner = Math.max(depth - 2 * bevel, 0.001);
  const geo = new THREE.ExtrudeGeometry(roundedShape(w - 2 * bevel, h - 2 * bevel, Math.max(r - bevel, 0.01)), {
    depth: inner,
    bevelEnabled: true,
    bevelSize: bevel,
    bevelThickness: bevel,
    bevelSegments: segments,
    curveSegments: 14,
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
      g.lineWidth = 3;
      for (let i = -size; i < size * 2; i += 8) {
        g.strokeStyle = "#a8a8a8";
        g.beginPath();
        g.moveTo(i, 0);
        g.lineTo(i + size, size);
        g.stroke();
      }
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
