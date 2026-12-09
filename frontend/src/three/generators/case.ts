import * as THREE from "three";
import { optionColor } from "@/lib/colors";
import { fabric, glass, leather, metal, wood } from "@/three/materials";
import type { BuiltModel } from "@/three/types";

type Opts = Record<string, string | undefined>;

export function buildCase(params: Record<string, unknown>, options: Opts): BuiltModel {
  const root = new THREE.Group();
  const finish = options.finish ?? "natural";
  const color = optionColor(finish, "#b98e5c");
  const slots = Number(params.slots ?? 3);
  if (params.shape === "box") {
    const w = 1.2 + slots * 0.55;
    const base = new THREE.Mesh(new THREE.BoxGeometry(w, 0.9, 2.4), wood(color));
    base.position.y = -0.2;
    root.add(base);
    const inner = new THREE.Mesh(new THREE.BoxGeometry(w - 0.3, 0.1, 2.1), fabric("#e4dfd2"));
    inner.position.y = 0.27;
    root.add(inner);
    const cushion = new THREE.CylinderGeometry(0.34, 0.34, 0.3, 24);
    const cm = fabric("#2a2d33");
    for (let i = 0; i < slots; i++) {
      const c = new THREE.Mesh(cushion, cm);
      const cols = Math.ceil(slots / 2);
      c.position.set(-((cols - 1) * 0.6) / 2 + (i % cols) * 0.6, 0.4, i < cols ? -0.5 : 0.5);
      root.add(c);
    }
    const lid = new THREE.Mesh(new THREE.BoxGeometry(w, 0.08, 2.4), glass());
    lid.position.set(0, 0.5, 0);
    lid.rotation.x = -0.35;
    lid.position.z = -0.7;
    root.add(lid);
    const frame = new THREE.Mesh(new THREE.BoxGeometry(w, 0.12, 0.12), metal("bronze"));
    frame.position.set(0, 0.28, 1.2);
    root.add(frame);
    root.rotation.set(0.45, -0.5, 0);
  } else {
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 0.9, 3.4, 48), fabric(color));
    body.rotation.z = Math.PI / 2;
    root.add(body);
    for (const x of [-1.71, 1.71]) {
      const cap = new THREE.Mesh(new THREE.CircleGeometry(0.9, 48), fabric(color));
      cap.rotation.y = x > 0 ? Math.PI / 2 : -Math.PI / 2;
      cap.position.x = x;
      root.add(cap);
    }
    const tie = new THREE.Mesh(new THREE.TorusGeometry(0.93, 0.07, 12, 48), leather("#8a5a35"));
    tie.rotation.y = Math.PI / 2;
    tie.position.x = 0.4;
    root.add(tie);
    const tail = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.9, 0.2), leather("#8a5a35"));
    tail.position.set(0.4, -1.0, 0.45);
    root.add(tail);
    root.rotation.set(0.35, -0.5, 0.15);
  }
  return { group: root };
}
