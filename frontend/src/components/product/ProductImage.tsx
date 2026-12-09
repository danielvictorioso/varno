import { useState } from "react";
import type { CSSProperties } from "react";
import { Icon } from "@/components/primitives/Icon";
import type { IconName } from "@/components/primitives/iconData";

export type ProductImageProps = {
  src?: string | null;
  alt: string;
  kind?: string;
  name?: string;
  width: number;
  height: number;
  loading?: "eager" | "lazy";
  fetchPriority?: "high" | "low" | "auto";
  className?: string;
};

const ICON_BY_KIND: Record<string, IconName> = { watch: "watch", strap: "strap" };
/** Below this width the box is a thumbnail: icon only, at a size that fits. */
const THUMB_MAX = 100;

/** A product still, or a designed stand-in in the same box when there is none or it fails to load. Never the browser's broken-image box. */
export function ProductImage({ src, alt, kind, name, width, height, loading, fetchPriority, className }: ProductImageProps) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  if (src && failedSrc !== src) {
    return <img className={className} src={src} alt={alt} width={width} height={height} loading={loading} fetchPriority={fetchPriority} onError={() => setFailedSrc(src)} />;
  }
  const thumb = width <= THUMB_MAX;
  const style: CSSProperties = thumb ? { width, height } : { width: "100%", maxWidth: width, aspectRatio: `${width} / ${height}` };
  return (
    <div className={`pimg${thumb ? " pimg--thumb" : ""}${className ? ` ${className}` : ""}`} role="img" aria-label={alt} style={style}>
      <Icon name={ICON_BY_KIND[kind ?? ""] ?? "box"} size={thumb ? 20 : 32} />
      {!thumb && name ? <span className="pimg__name clamp-2">{name}</span> : null}
    </div>
  );
}
