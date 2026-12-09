import * as THREE from "three";
import { optionColor } from "@/lib/colors";

export type Finish = "steel" | "black-pvd" | "bronze" | "titanium" | string;

const METAL: Record<string, { color: string; roughness: number }> = {
  steel: { color: "#cfd3d8", roughness: 0.28 },
  "black-pvd": { color: "#2a2e35", roughness: 0.34 },
  bronze: { color: "#b9854f", roughness: 0.36 },
  titanium: { color: "#8f949a", roughness: 0.42 },
};

export function metal(finish: Finish | undefined): THREE.MeshPhysicalMaterial {
  const p = METAL[finish ?? "steel"] ?? { color: "#cfd3d8", roughness: 0.28 };
  return new THREE.MeshPhysicalMaterial({ color: p.color, metalness: 1, roughness: p.roughness, clearcoat: 0.2, clearcoatRoughness: 0.4 });
}

export function leather(color: string): THREE.MeshPhysicalMaterial {
  return new THREE.MeshPhysicalMaterial({ color, roughness: 0.55, metalness: 0, sheen: 0.4, sheenRoughness: 0.6, sheenColor: new THREE.Color(color).multiplyScalar(1.4) });
}

export function rubber(color: string): THREE.MeshPhysicalMaterial {
  return new THREE.MeshPhysicalMaterial({ color, roughness: 0.82, metalness: 0 });
}

export function fabric(color: string): THREE.MeshPhysicalMaterial {
  return new THREE.MeshPhysicalMaterial({ color, roughness: 0.96, metalness: 0, sheen: 0.8, sheenRoughness: 0.9, sheenColor: new THREE.Color(color).multiplyScalar(1.3) });
}

export function wood(color: string): THREE.MeshPhysicalMaterial {
  return new THREE.MeshPhysicalMaterial({ color, roughness: 0.5, metalness: 0, clearcoat: 0.4, clearcoatRoughness: 0.35 });
}

export function glass(): THREE.MeshPhysicalMaterial {
  return new THREE.MeshPhysicalMaterial({ color: "#ffffff", roughness: 0.05, metalness: 0, transparent: true, opacity: 0.14, clearcoat: 1, side: THREE.DoubleSide, depthWrite: false });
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
