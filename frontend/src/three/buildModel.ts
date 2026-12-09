import * as THREE from "three";
import type { ModelParams, VariantOptions } from "@/api/types";
import type { BuiltModel } from "@/three/types";

const FIT: Record<string, number> = { watch: 1, strap: 0.95, case: 1.9, leather: 2.3 };

type Options = VariantOptions & Record<string, string | undefined>;

/** Every generator is its own lazy chunk so the scene core stays under the 3D budget. */
export async function buildModel(model: ModelParams, options: Options): Promise<BuiltModel> {
  let built: BuiltModel;
  switch (model.type) {
    case "watch":
      built = (await import("@/three/generators/watch")).buildWatch(model, options);
      break;
    case "strap":
      built = (await import("@/three/generators/strap")).buildStrap(model, options);
      break;
    case "case":
      built = (await import("@/three/generators/case")).buildCase(model, options);
      break;
    default:
      built = (await import("@/three/generators/leather")).buildLeather(model, options);
  }
  built.group.scale.multiplyScalar(FIT[model.type] ?? 1);
  return built;
}

export function disposeModel(group: THREE.Object3D) {
  group.traverse((o) => {
    if (o instanceof THREE.Mesh || o instanceof THREE.InstancedMesh) {
      o.geometry.dispose();
      const m = o.material as THREE.Material | THREE.Material[];
      (Array.isArray(m) ? m : [m]).forEach((x) => {
        (["map", "bumpMap"] as const).forEach((k) => (x as THREE.MeshStandardMaterial)[k]?.dispose());
        x.dispose();
      });
    }
  });
}
