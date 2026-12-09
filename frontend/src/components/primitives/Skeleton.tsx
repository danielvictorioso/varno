import type { CSSProperties } from "react";

export function Skeleton({ width, height, className, style }: { width?: number | string; height?: number | string; className?: string; style?: CSSProperties }) {
  return <span aria-hidden="true" className={`skeleton ${className ?? ""}`} style={{ width, height, ...style }} />;
}
