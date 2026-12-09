import type { Variant } from "@/api/types";

export const OPTION_ORDER = ["finish", "dial", "strap", "color", "size", "lugWidthMm"];
export const OPTION_LABEL: Record<string, string> = { finish: "Finish", dial: "Dial", strap: "Strap", color: "Colour", size: "Size", lugWidthMm: "Lug width" };

export type OptionGroup = { key: string; label: string; values: string[] };

export function optionGroups(variants: Variant[]): OptionGroup[] {
  const keys = new Set<string>();
  variants.forEach((v) => Object.keys(v.options).forEach((k) => keys.add(k)));
  return [...keys]
    .sort((a, b) => (OPTION_ORDER.indexOf(a) + 99) % 99 - (OPTION_ORDER.indexOf(b) + 99) % 99)
    .map((key) => ({
      key,
      label: OPTION_LABEL[key] ?? key,
      values: [...new Set(variants.map((v) => (v.options as Record<string, string | undefined>)[key]).filter((x): x is string => !!x))],
    }))
    .filter((g) => g.values.length > 1);
}

/** Pick the variant matching the chosen value, keeping as many other options as possible. */
export function pickVariant(variants: Variant[], current: Variant, key: string, value: string): Variant {
  const opts = current.options as Record<string, string | undefined>;
  let best: Variant | undefined;
  let bestScore = -1;
  for (const v of variants) {
    const o = v.options as Record<string, string | undefined>;
    if (o[key] !== value) continue;
    const score = Object.keys(opts).filter((k) => k !== key && o[k] === opts[k]).length;
    if (score > bestScore) {
      best = v;
      bestScore = score;
    }
  }
  return best ?? current;
}

export function humanizeSpec(key: string): string {
  const unit = key.endsWith("Mm") ? " (mm)" : key.endsWith("M") && key.length > 2 && /[a-z]M$/.test(key) ? " (m)" : "";
  const base = unit ? key.replace(/Mm?$/, "") : key;
  const words = base.replace(/([A-Z])/g, " $1").toLowerCase().trim();
  return words.charAt(0).toUpperCase() + words.slice(1) + unit;
}

export function formatSpecValue(v: unknown): string {
  if (Array.isArray(v)) return v.join(", ");
  if (typeof v === "boolean") return v ? "Yes" : "No";
  return String(v);
}
