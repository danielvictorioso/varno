import { MODEL_FIELDS } from "@/routes/admin/productForm";

const FIELD_LABELS: Record<string, string> = {
  sku: "SKU",
  name: "Name",
  pricecents: "Price",
  compareatcents: "Compare-at price",
  stockonhand: "Stock on hand",
  stockreserved: "Reserved stock",
  isactive: "Active",
  position: "Position",
  url: "URL",
  alt: "Alt text",
  k: "Name",
  v: "Value",
  slug: "Slug",
  tagline: "Tagline",
  description: "Description",
  categoryid: "Category",
  kind: "Kind",
  featuredrank: "Featured rank",
  variants: "Variants",
  images: "Images",
  specs: "Specs",
  model: "3D model",
};

const GROUP_NOUNS: Record<string, string> = { variants: "Variant", images: "Image", specs: "Spec" };

function titleCase(key: string): string {
  const spaced = key
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/[_-]+/g, " ")
    .toLowerCase();
  return spaced.charAt(0).toUpperCase() + spaced.slice(1);
}

function modelLabel(key: string): string | undefined {
  for (const fields of Object.values(MODEL_FIELDS)) {
    const f = fields.find((x) => x.key.toLowerCase() === key.toLowerCase());
    if (f) return f.label;
  }
  return undefined;
}

/**
 * Turns an API field path into a human label: "variants[0].sku" becomes "Variant 1, SKU",
 * "Images[1].Alt" becomes "Image 2, Alt text", "model.caseDiameterMm" becomes "3D model, Case diameter (mm)".
 */
export function humanizeFieldPath(path: string): string {
  const parts = path.split(".").filter(Boolean);
  const inModel = parts[0]?.toLowerCase() === "model";
  return parts
    .map((part, i) => {
      const m = /^([^[\]]+)\[(\d+)\]$/.exec(part);
      if (m) {
        const group = (m[1] as string).toLowerCase();
        return `${GROUP_NOUNS[group] ?? titleCase(group).replace(/s$/, "")} ${Number(m[2]) + 1}`;
      }
      if (inModel && i > 0) return modelLabel(part) ?? titleCase(part);
      return FIELD_LABELS[part.toLowerCase()] ?? titleCase(part);
    })
    .join(", ");
}
