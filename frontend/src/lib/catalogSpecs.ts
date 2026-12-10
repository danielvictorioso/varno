import type { ProductDetail } from "@/api/types";
import { formatSpecValue, humanizeSpec } from "@/routes/product/variants";

/** Lug width and strap width read as "Lug width 20 mm"; every other spec keeps its usual label and value. */
export function specLabelValue(key: string, value: unknown): { label: string; value: string } {
  if (key === "lugWidthMm") return { label: "Lug width", value: `${String(value)} mm` };
  if (key === "widthMm") return { label: "Width", value: `${String(value)} mm` };
  return { label: humanizeSpec(key), value: formatSpecValue(value) };
}

export type CompareRow = { key: string; label: string; values: string[]; differs: boolean };

/** Spec keys in order of first appearance across the products; a product without a spec shows a dash. */
export function buildCompareRows(products: ProductDetail[]): CompareRow[] {
  const keys: string[] = [];
  for (const p of products) for (const k of Object.keys(p.specs)) if (!keys.includes(k)) keys.push(k);
  return keys.map((key) => {
    const cells = products.map((p) => (key in p.specs ? specLabelValue(key, p.specs[key]) : null));
    const values = cells.map((c) => c?.value ?? "-");
    const label = (cells.find((c) => c) ?? { label: humanizeSpec(key) }).label;
    return { key, label, values, differs: new Set(values).size > 1 };
  });
}
