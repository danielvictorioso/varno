import * as THREE from "three";
import { optionColor } from "@/lib/colors";
import { leather, matte } from "@/three/materials";
import { patternTexture, roundedShape, slab, stitchPolyline } from "@/three/generators/parts";
import type { BuiltModel } from "@/three/types";

type Opts = Record<string, string | undefined>;

export function buildLeather(params: Record<string, unknown>, options: Opts): BuiltModel {
  const color = optionColor(options.strap, "#5a3a25");
  const mat = leather(color);
  mat.bumpMap = patternTexture("leather", [3, 2]);
  mat.bumpScale = 0.5;
  const dark = leather(new THREE.Color(color).multiplyScalar(0.7).getStyle());
  const root = new THREE.Group();
  const slots = Math.min(Number(params.cardSlots ?? params.slots ?? 4), 4);
  const W = 3.3;
  const H = 2.1;
  // Body: thick folded panel with a soft edge.
  const back = new THREE.Mesh(slab(W, H, 0.22, 0.16, 0.07), mat);
  root.add(back);
  const thread = matte("#e8dcbc", 0.8);
  // Staggered pockets with the cards peeking out of the top edge.
  const cardColors = ["#1f2227", "#d8d4cb", "#6c7480", "#b8452a"];
  for (let i = 0; i < slots; i++) {
    const top = -H / 2 + 0.78 + (slots - 1 - i) * 0.27;
    const ph = top + H / 2 - 0.1;
    const card = new THREE.Mesh(slab(2.5, 0.8, 0.08, 0.025, 0.008), matte(cardColors[i] ?? "#ccc", 0.5));
    card.position.set(0, top + 0.12 - 0.4, 0.1 + i * 0.045);
    root.add(card);
    const pocket = new THREE.Mesh(slab(W - 0.14, ph, 0.18, 0.05, 0.02), i % 2 === 0 ? mat : dark);
    pocket.position.set(0, -H / 2 + 0.07 + ph / 2, 0.12 + i * 0.045 + 0.03);
    root.add(pocket);
    const z = 0.12 + i * 0.045 + 0.03 + 0.027;
    const x = (W - 0.14) / 2 - 0.1;
    const y0 = -H / 2 + 0.07 + 0.1;
    const y1 = -H / 2 + 0.07 + ph - 0.1;
    const edge = [new THREE.Vector2(-x, y0), new THREE.Vector2(-x, y1), new THREE.Vector2(x, y1), new THREE.Vector2(x, y0)];
    root.add(stitchPolyline(edge, z, thread, { closed: false, step: 0.085, len: 0.045, size: 0.011 }));
  }
  // Perimeter stitching on the front panel
  const outline = roundedShape(W - 0.3, H - 0.3, 0.14).getSpacedPoints(140);
  root.add(stitchPolyline(outline, 0.086, thread, { step: 0.085, len: 0.045, size: 0.011 }));
  root.rotation.set(-0.55, -0.42, 0.06);
  return { group: root };
}
