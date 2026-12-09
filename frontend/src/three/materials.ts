import * as THREE from "three";
import { optionColor } from "@/lib/colors";

export type Finish = "steel" | "black-pvd" | "bronze" | "titanium" | string;
export type MetalMode = "polished" | "brushed";

type MetalSpec = { color: string; polished: number; brushed: number; clearcoat: number; env: number };

const STEEL: MetalSpec = { color: "#d3d7dc", polished: 0.16, brushed: 0.34, clearcoat: 0, env: 1.5 };
const METAL: Record<string, MetalSpec> = {
  steel: STEEL,
  "black-pvd": { color: "#2b2e35", polished: 0.2, brushed: 0.34, clearcoat: 0.55, env: 1.3 },
  bronze: { color: "#c08850", polished: 0.2, brushed: 0.38, clearcoat: 0.12, env: 1.1 },
  titanium: { color: "#8d9298", polished: 0.38, brushed: 0.52, clearcoat: 0, env: 1 },
};

let brushedTex: THREE.CanvasTexture | null = null;

/** Fine streak roughness map shared by every brushed metal: reads as directional brushing under the softboxes. */
function brushedMap(): THREE.CanvasTexture {
  if (brushedTex) return brushedTex;
  const c = document.createElement("canvas");
  c.width = 256;
  c.height = 256;
  const g = c.getContext("2d");
  if (g) {
    let seed = 11;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    g.fillStyle = "#9a9a9a";
    g.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 900; i++) {
      const v = Math.floor(120 + rnd() * 110);
      g.fillStyle = `rgba(${v},${v},${v},0.5)`;
      g.fillRect(rnd() * 256, rnd() * 256, 20 + rnd() * 120, 1);
    }
  }
  brushedTex = new THREE.CanvasTexture(c);
  brushedTex.wrapS = brushedTex.wrapT = THREE.RepeatWrapping;
  brushedTex.userData.shared = true;
  return brushedTex;
}

export function metal(finish: Finish | undefined, mode: MetalMode = "brushed"): THREE.MeshPhysicalMaterial {
  const p = METAL[finish ?? "steel"] ?? STEEL;
  const m = new THREE.MeshPhysicalMaterial({
    color: p.color,
    metalness: 1,
    roughness: mode === "polished" ? p.polished : p.brushed,
    clearcoat: p.clearcoat,
    clearcoatRoughness: 0.18,
    envMapIntensity: p.env,
  });
  if (mode === "brushed") m.roughnessMap = brushedMap();
  if (finish === "bronze") {
    m.sheen = 0.25;
    m.sheenRoughness = 0.7;
    m.sheenColor = new THREE.Color("#6f8a6a");
  }
  return m;
}

export function leather(color: string): THREE.MeshPhysicalMaterial {
  return new THREE.MeshPhysicalMaterial({ color, roughness: 0.55, metalness: 0, sheen: 0.4, sheenRoughness: 0.6, sheenColor: new THREE.Color(color).multiplyScalar(1.4), clearcoat: 0.1, clearcoatRoughness: 0.5 });
}

export function rubber(color: string): THREE.MeshPhysicalMaterial {
  return new THREE.MeshPhysicalMaterial({ color, roughness: 0.78, metalness: 0, sheen: 0.3, sheenRoughness: 0.8, sheenColor: new THREE.Color(color).multiplyScalar(2) });
}

export function fabric(color: string): THREE.MeshPhysicalMaterial {
  return new THREE.MeshPhysicalMaterial({ color, roughness: 0.96, metalness: 0, sheen: 0.8, sheenRoughness: 0.9, sheenColor: new THREE.Color(color).multiplyScalar(1.3) });
}

export function wood(color: string): THREE.MeshPhysicalMaterial {
  return new THREE.MeshPhysicalMaterial({ color, roughness: 0.5, metalness: 0, clearcoat: 0.4, clearcoatRoughness: 0.35 });
}

/** Sapphire look: near-clear, strongly specular, with an index of refraction and a hard clearcoat. */
export function glass(): THREE.MeshPhysicalMaterial {
  return new THREE.MeshPhysicalMaterial({
    color: "#ffffff",
    roughness: 0.02,
    metalness: 0,
    transparent: true,
    opacity: 0.12,
    ior: 1.77,
    specularIntensity: 1,
    clearcoat: 1,
    clearcoatRoughness: 0,
    envMapIntensity: 1.4,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
}

export function matte(color: string, roughness = 0.55): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({ color, roughness, metalness: 0.05, side: THREE.DoubleSide });
}

export function lume(): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({ color: "#e8e4c8", roughness: 0.6, emissive: "#7e8a5e", emissiveIntensity: 0.18 });
}

/** Strap option -> material family. */
export function strapMaterial(strap: string | undefined): THREE.Material {
  const color = optionColor(strap);
  if (!strap) return leather("#1d1a18");
  if (strap.includes("bracelet")) return metal(strap.startsWith("titanium") ? "titanium" : "steel");
  if (strap === "rubber") return rubber(color);
  if (strap.includes("canvas") || strap.includes("nylon")) return fabric(color);
  return leather(color);
}
