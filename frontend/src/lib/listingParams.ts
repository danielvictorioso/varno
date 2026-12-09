import type { ListingFilters, SortKey } from "@/api/types";

export const SORTS: { value: SortKey; label: string }[] = [
  { value: "featured", label: "Featured" },
  { value: "newest", label: "Newest" },
  { value: "price_asc", label: "Price, low to high" },
  { value: "price_desc", label: "Price, high to low" },
  { value: "rating", label: "Top rated" },
];
const SORT_KEYS = new Set<string>(SORTS.map((s) => s.value));

function intParam(v: string | null): number | null {
  if (v === null || !/^\d+$/.test(v)) return null;
  return Number(v);
}

/** Reads the listing state out of the URL; anything malformed is ignored rather than rejected. */
export function parseListing(sp: URLSearchParams, lockedCategory?: string): ListingFilters {
  const sort = sp.get("sort");
  return {
    q: (sp.get("q") ?? "").trim().slice(0, 100),
    category: lockedCategory ?? sp.get("category") ?? "",
    priceMin: intParam(sp.get("priceMin")),
    priceMax: intParam(sp.get("priceMax")),
    material: [...new Set(sp.getAll("material").filter(Boolean))],
    caseSize: [...new Set(sp.getAll("caseSize").map(intParam).filter((n): n is number => n !== null))],
    inStock: sp.get("inStock") === "1" || sp.get("inStock") === "true",
    sort: sort && SORT_KEYS.has(sort) ? (sort as SortKey) : null,
  };
}

/** Serialises filters to the URL form (cents for prices, `inStock=1`); empty values are left out. */
export function toSearchParams(f: ListingFilters, lockedCategory?: string): URLSearchParams {
  const sp = new URLSearchParams();
  if (f.q) sp.set("q", f.q);
  if (f.category && !lockedCategory) sp.set("category", f.category);
  if (f.priceMin !== null) sp.set("priceMin", String(f.priceMin));
  if (f.priceMax !== null) sp.set("priceMax", String(f.priceMax));
  for (const m of f.material) sp.append("material", m);
  for (const c of f.caseSize) sp.append("caseSize", String(c));
  if (f.inStock) sp.set("inStock", "1");
  if (f.sort) sp.set("sort", f.sort);
  return sp;
}

/** Query object for `GET /products`. */
export function toApiQuery(f: ListingFilters) {
  return {
    q: f.q || undefined,
    category: f.category || undefined,
    priceMin: f.priceMin ?? undefined,
    priceMax: f.priceMax ?? undefined,
    material: f.material,
    caseSize: f.caseSize,
    inStock: f.inStock ? true : undefined,
    sort: f.sort ?? undefined,
  };
}

/** True when both bounds are set and the minimum is above the maximum; the API would answer 400, so no request is sent. */
export function priceRangeInvalid(f: ListingFilters): boolean {
  return f.priceMin !== null && f.priceMax !== null && f.priceMin > f.priceMax;
}

export function activeFilterCount(f: ListingFilters, lockedCategory?: string): number {
  return (
    (f.category && !lockedCategory ? 1 : 0) +
    (f.priceMin !== null || f.priceMax !== null ? 1 : 0) +
    f.material.length +
    f.caseSize.length +
    (f.inStock ? 1 : 0)
  );
}

export type FilterChip = { key: string; label: string; remove: Partial<ListingFilters> };

export function filterChips(
  f: ListingFilters,
  opts: { lockedCategory?: string; categoryName?: (slug: string) => string | undefined; money: (cents: number) => string },
): FilterChip[] {
  const chips: FilterChip[] = [];
  if (f.category && !opts.lockedCategory) chips.push({ key: "category", label: opts.categoryName?.(f.category) ?? f.category, remove: { category: "" } });
  if (f.priceMin !== null || f.priceMax !== null) {
    const label =
      f.priceMin !== null && f.priceMax !== null
        ? `${opts.money(f.priceMin)} to ${opts.money(f.priceMax)}`
        : f.priceMin !== null
          ? `From ${opts.money(f.priceMin)}`
          : `Up to ${opts.money(f.priceMax as number)}`;
    chips.push({ key: "price", label, remove: { priceMin: null, priceMax: null } });
  }
  for (const m of f.material) chips.push({ key: `material:${m}`, label: m, remove: { material: f.material.filter((x) => x !== m) } });
  for (const c of f.caseSize) chips.push({ key: `caseSize:${c}`, label: `${c} mm`, remove: { caseSize: f.caseSize.filter((x) => x !== c) } });
  if (f.inStock) chips.push({ key: "inStock", label: "In stock", remove: { inStock: false } });
  return chips;
}

export function clearedFilters(f: ListingFilters): ListingFilters {
  return { ...f, category: "", priceMin: null, priceMax: null, material: [], caseSize: [], inStock: false };
}

/** Dollars typed in the UI to cents; returns null for empty or invalid input. */
export function dollarsToCents(input: string): number | null {
  const t = input.trim().replace(/[$,\s]/g, "");
  if (!/^\d+(\.\d{1,2})?$/.test(t)) return null;
  return Math.round(Number(t) * 100);
}

export function centsToDollars(cents: number | null): string {
  if (cents === null) return "";
  return cents % 100 === 0 ? String(cents / 100) : (cents / 100).toFixed(2);
}

export function listingTitle(f: ListingFilters): string {
  return f.q ? `Results for “${f.q}”` : "All products";
}
