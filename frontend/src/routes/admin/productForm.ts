import type { AdminProduct, ProductInput, ProductStatus } from "@/api/admin";
import type { ModelParams, VariantOptions } from "@/api/types";

export const OPTION_KEYS = ["finish", "dial", "strap", "color", "size"] as const;
export type OptionKey = (typeof OPTION_KEYS)[number];

export type VariantForm = {
  key: string;
  sku: string;
  name: string;
  options: Record<OptionKey, string>;
  price: string;
  compareAt: string;
  stockOnHand: string;
  stockReserved: number;
  isActive: boolean;
  /** True for rows that came from the server; their sku is the match key and stays fixed. */
  saved: boolean;
};
export type ImageForm = { key: string; url: string; alt: string; variantSku: string };
export type SpecForm = { key: string; k: string; v: string };

export type ModelType = ModelParams["type"];
export type ProductForm = {
  slug: string;
  name: string;
  tagline: string;
  description: string;
  categoryId: string;
  kind: string;
  status: ProductStatus;
  featuredRank: string;
  images: ImageForm[];
  variants: VariantForm[];
  specs: SpecForm[];
  modelType: ModelType;
  model: Record<string, string>;
  /** Model keys the form has no field for are carried through untouched. */
  modelExtra: Record<string, unknown>;
};

export type ModelField = { key: string; label: string; kind: "number" | "text" | "select"; options?: string[]; hint?: string };

export const MODEL_FIELDS: Record<ModelType, ModelField[]> = {
  watch: [
    { key: "caseDiameterMm", label: "Case diameter (mm)", kind: "number" },
    { key: "lugWidthMm", label: "Lug width (mm)", kind: "number" },
    { key: "bezel", label: "Bezel", kind: "select", options: ["smooth", "faceted", "tachymeter", "bidirectional-24h", "unidirectional-120"] },
    { key: "hands", label: "Hands", kind: "text", hint: "For example sword" },
    { key: "indices", label: "Indices", kind: "text", hint: "For example baton" },
  ],
  strap: [
    { key: "material", label: "Material", kind: "select", options: ["leather", "nylon", "metal", "rubber"] },
    { key: "stitching", label: "Stitching", kind: "select", options: ["none", "contrast"] },
    { key: "lugWidthMm", label: "Lug width (mm)", kind: "number" },
  ],
  case: [
    { key: "shape", label: "Shape", kind: "select", options: ["box", "roll"] },
    { key: "slots", label: "Slots", kind: "number" },
  ],
  leather: [
    { key: "shape", label: "Shape", kind: "text", hint: "For example wallet" },
    { key: "slots", label: "Card slots", kind: "number" },
  ],
};

export const MODEL_TYPES: ModelType[] = ["watch", "strap", "case", "leather"];

let counter = 0;
export function newKey(): string {
  counter += 1;
  return `k${counter}`;
}

/* ---------- money ---------- */

/** "12.5" -> 1250. Empty or malformed input is `null`. */
export function dollarsToCents(input: string): number | null {
  const s = input.trim().replace(/^\$/, "");
  if (!/^\d+(\.\d{1,2})?$/.test(s)) return null;
  return Math.round(Number(s) * 100);
}

export function centsToDollars(cents: number): string {
  return (cents / 100).toFixed(2);
}

/* ---------- build the form ---------- */

export function emptyVariant(): VariantForm {
  return {
    key: newKey(),
    sku: "",
    name: "",
    options: { finish: "", dial: "", strap: "", color: "", size: "" },
    price: "",
    compareAt: "",
    stockOnHand: "0",
    stockReserved: 0,
    isActive: true,
    saved: false,
  };
}

export function emptyForm(categoryId: string): ProductForm {
  return {
    slug: "",
    name: "",
    tagline: "",
    description: "",
    categoryId,
    kind: "watch",
    status: "draft",
    featuredRank: "",
    images: [],
    variants: [emptyVariant()],
    specs: [],
    modelType: "watch",
    model: { caseDiameterMm: "40", lugWidthMm: "20", bezel: "smooth", hands: "sword", indices: "baton" },
    modelExtra: {},
  };
}

export function formFromProduct(p: AdminProduct): ProductForm {
  const { type, ...rest } = p.model;
  const known = new Set((MODEL_FIELDS[type] ?? []).map((f) => f.key));
  const model: Record<string, string> = {};
  const modelExtra: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(rest)) {
    if (known.has(k) && (typeof v === "string" || typeof v === "number")) model[k] = String(v);
    else modelExtra[k] = v;
  }
  return {
    slug: p.slug,
    name: p.name,
    tagline: p.tagline,
    description: p.description,
    categoryId: p.category.id,
    kind: p.kind,
    status: p.status,
    featuredRank: p.featuredRank === null || p.featuredRank === undefined ? "" : String(p.featuredRank),
    images: p.images.map((i) => ({ key: newKey(), url: i.url, alt: i.alt, variantSku: i.variantSku ?? "" })),
    variants: [...p.variants]
      .sort((a, b) => a.position - b.position)
      .map((v) => ({
        key: newKey(),
        sku: v.sku,
        name: v.name,
        options: {
          finish: v.options.finish ?? "",
          dial: v.options.dial ?? "",
          strap: v.options.strap ?? "",
          color: v.options.color ?? "",
          size: v.options.size ?? "",
        },
        price: centsToDollars(v.priceCents),
        compareAt: v.compareAtCents === null ? "" : centsToDollars(v.compareAtCents),
        stockOnHand: String(v.stockOnHand),
        stockReserved: v.stockReserved,
        isActive: v.isActive,
        saved: true,
      })),
    specs: Object.entries(p.specs).map(([k, v]) => ({ key: newKey(), k, v: String(v) })),
    modelType: type,
    model,
    modelExtra,
  };
}

/* ---------- build the request ---------- */

const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/** Numeric-looking spec values go out as numbers so `caseSizeMm: 39` keeps its type. */
function specValue(v: string): string | number {
  const t = v.trim();
  return /^-?\d+(\.\d+)?$/.test(t) ? Number(t) : t;
}

export function buildModel(form: ProductForm): ModelParams {
  const model: ModelParams = { ...form.modelExtra, type: form.modelType };
  for (const f of MODEL_FIELDS[form.modelType]) {
    const raw = (form.model[f.key] ?? "").trim();
    if (raw === "") continue;
    model[f.key] = f.kind === "number" ? Number(raw) : raw;
  }
  return model;
}

export type FieldErrors = Record<string, string>;

export function toInput(form: ProductForm): { input: ProductInput | null; errors: FieldErrors } {
  const errors: FieldErrors = {};
  if (!form.name.trim()) errors.name = "Enter a name.";
  if (!form.slug.trim()) errors.slug = "Enter a slug.";
  else if (!SLUG.test(form.slug.trim())) errors.slug = "Use lowercase letters, numbers and hyphens.";
  if (!form.categoryId) errors.categoryId = "Choose a category.";
  if (!form.kind.trim()) errors.kind = "Enter a kind.";
  if (form.featuredRank.trim() !== "" && !/^\d+$/.test(form.featuredRank.trim())) errors.featuredRank = "Enter a whole number or leave it empty.";
  if (form.variants.length === 0) errors.variants = "Add at least one variant.";
  else if (!form.variants.some((v) => v.isActive)) errors.variants = "Keep at least one active variant.";

  const seen = new Map<string, number>();
  form.variants.forEach((v, i) => {
    const sku = v.sku.trim();
    if (!sku) errors[`variants[${i}].sku`] = "Enter a SKU.";
    else if (seen.has(sku.toLowerCase())) errors[`variants[${i}].sku`] = "This SKU is used twice in this product.";
    else seen.set(sku.toLowerCase(), i);
    if (!v.name.trim()) errors[`variants[${i}].name`] = "Enter a name.";
    if (dollarsToCents(v.price) === null) errors[`variants[${i}].priceCents`] = "Enter a price like 120 or 120.50.";
    if (v.compareAt.trim() !== "" && dollarsToCents(v.compareAt) === null) errors[`variants[${i}].compareAtCents`] = "Enter a price like 150 or 150.00.";
    if (!/^\d+$/.test(v.stockOnHand.trim())) errors[`variants[${i}].stockOnHand`] = "Enter a whole number, zero or more.";
    else if (Number(v.stockOnHand) < v.stockReserved) errors[`variants[${i}].stockOnHand`] = `Cannot be below the ${v.stockReserved} reserved by open orders.`;
  });
  form.images.forEach((im, i) => {
    if (!im.url.trim()) errors[`images[${i}].url`] = "Enter an image URL.";
    if (!im.alt.trim()) errors[`images[${i}].alt`] = "Describe the image for screen readers.";
  });
  const keys = new Set<string>();
  form.specs.forEach((s, i) => {
    if (!s.k.trim()) errors[`specs[${i}].k`] = "Enter a name.";
    else if (keys.has(s.k.trim())) errors[`specs[${i}].k`] = "This name is used twice.";
    else keys.add(s.k.trim());
  });
  for (const f of MODEL_FIELDS[form.modelType]) {
    const raw = (form.model[f.key] ?? "").trim();
    if (f.kind === "number" && raw !== "" && !Number.isFinite(Number(raw))) errors[`model.${f.key}`] = "Enter a number.";
  }
  if (Object.keys(errors).length > 0) return { input: null, errors };

  const specs: Record<string, string | number> = {};
  for (const s of form.specs) if (s.k.trim()) specs[s.k.trim()] = specValue(s.v);

  const input: ProductInput = {
    slug: form.slug.trim(),
    name: form.name.trim(),
    tagline: form.tagline.trim(),
    description: form.description.trim(),
    categoryId: form.categoryId,
    kind: form.kind.trim(),
    specs,
    model: buildModel(form),
    status: form.status,
    featuredRank: form.featuredRank.trim() === "" ? null : Number(form.featuredRank),
    images: form.images.map((im) => ({ url: im.url.trim(), alt: im.alt.trim(), variantSku: im.variantSku || null })),
    variants: form.variants.map((v, position) => {
      const options: VariantOptions = {};
      for (const k of OPTION_KEYS) if (v.options[k].trim()) options[k] = v.options[k].trim();
      return {
        sku: v.sku.trim(),
        name: v.name.trim(),
        options,
        priceCents: dollarsToCents(v.price) ?? 0,
        compareAtCents: v.compareAt.trim() === "" ? null : dollarsToCents(v.compareAt),
        stockOnHand: Number(v.stockOnHand),
        position,
        isActive: v.isActive,
      };
    }),
  };
  return { input, errors };
}

/** Stable text for dirty comparison; row keys are client-only and left out. */
export function snapshot(form: ProductForm): string {
  return JSON.stringify(form, (k, v) => (k === "key" ? undefined : v));
}

/** "is already used" -> "This field is already used."; keeps full sentences as they are. */
export function sentence(message: string): string {
  const m = message.trim();
  const s = /^(is|must|should|has|cannot|can't)\b/i.test(m) ? `This field ${m}` : m.charAt(0).toUpperCase() + m.slice(1);
  return /[.!?]$/.test(s) ? s : `${s}.`;
}

/** Server `errors[]` keyed by lowercased field so `Variants[1].Sku` and `variants[1].sku` both match. */
export function indexServerErrors(errors: { field: string; message: string }[]): FieldErrors {
  const out: FieldErrors = {};
  for (const e of errors) out[e.field.toLowerCase()] = sentence(e.message);
  return out;
}

/** Looks up one field in a map built with `indexServerErrors` or `toInput`. */
export function fieldError(map: FieldErrors, field: string): string | undefined {
  return map[field.toLowerCase()] ?? map[field];
}
