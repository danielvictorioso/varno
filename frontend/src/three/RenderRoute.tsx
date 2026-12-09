import { useEffect, useState } from "react";
import { useSearchParams } from "react-router";
import { StillScene } from "@/three/Scene";
import { api } from "@/api/client";
import type { ProductDetail } from "@/api/types";

/** Hidden route used by `npm run renders`: draws one variant on the studio sweep at 4:5. */
export function RenderRoute() {
  const [params] = useSearchParams();
  const slug = params.get("slug") ?? "";
  const sku = params.get("sku") ?? "";
  const [product, setProduct] = useState<ProductDetail | null>(null);
  useEffect(() => {
    void api<ProductDetail>(`/products/${slug}`).then(setProduct);
  }, [slug]);
  const variant = product?.variants.find((v) => v.sku === sku);
  return (
    <div id="render-root" style={{ width: 800, height: 1000, position: "fixed", top: 0, left: 0, zIndex: 999, background: "#e7e9e6" }}>
      {product && variant ? (
        <StillScene
          model={product.model}
          options={variant.options}
          onReady={() => {
            setTimeout(() => {
              (window as unknown as { __renderReady: boolean }).__renderReady = true;
            }, 400);
          }}
        />
      ) : null}
    </div>
  );
}
