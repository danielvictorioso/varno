import type * as THREE from "three";

export type BuiltModel = {
  group: THREE.Group;
  /** Watches only: moves the hands to this time. */
  setTime?: (d: Date) => void;
};
