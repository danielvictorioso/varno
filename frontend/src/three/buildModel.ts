import * as THREE from "three";
import type { ModelParams, VariantOptions } from "@/api/types";
import { buildCase } from "@/three/generators/case";
import { buildLeather } from "@/three/generators/leather";
import { buildStrap } from "@/three/generators/strap";
import { buildWatch } from "@/three/generators/watch";
import type { BuiltModel } from "@/three/types";

const FIT: Record<string, number> = { watch: 1, strap: 1.2, case: 1.9, leather: 2.3 };

export function buildModel(model: ModelParams, options: VariantOptions & Record<string, string | undefined>): BuiltModel {
  let built: BuiltModel;
  switch (model.type) {
    case "watch":
      built = buildWatch(model, options);
      break;
    case "strap":
      built = buildStrap(model, options);
      break;
    case "case":
      built = buildCase(model, options);
      break;
    default:
      built = buildLeather(model, options);
  }
  built.group.scale.multiplyScalar(FIT[model.type] ?? 1);
  return built;
}

export function disposeModel(group: THREE.Object3D) {
  group.traverse((o) => {
    if (o instanceof THREE.Mesh) {
      o.geometry.dispose();
      const m = o.material as THREE.Material | THREE.Material[];
      (Array.isArray(m) ? m : [m]).forEach((x) => x.dispose());
    }
  });
}
