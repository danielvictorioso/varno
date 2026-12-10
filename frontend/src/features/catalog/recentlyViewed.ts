import { useSyncExternalStore } from "react";
import type { ProductCard } from "@/api/types";
import { readJson, writeJson } from "@/features/catalog/storage";

export const RECENT_MAX = 12;
const KEY = "varno.recent";

/** Only the card fields are kept, so the entry stays small and never carries variants or models. */
function toCard(p: ProductCard): ProductCard {
  return {
    id: p.id,
    slug: p.slug,
    name: p.name,
    tagline: p.tagline,
    kind: p.kind,
    category: p.category,
    fromPriceCents: p.fromPriceCents,
    compareAtCents: p.compareAtCents,
    image: p.image,
    ratingAvg: p.ratingAvg,
    ratingCount: p.ratingCount,
    inStock: p.inStock,
  };
}

function parse(raw: unknown): ProductCard[] {
  if (!Array.isArray(raw)) return [];
  const out: ProductCard[] = [];
  for (const r of raw) {
    if (!r || typeof r !== "object") continue;
    const o = r as Partial<ProductCard>;
    if (typeof o.slug !== "string" || typeof o.name !== "string" || typeof o.id !== "string" || typeof o.fromPriceCents !== "number" || !o.category) continue;
    if (out.some((c) => c.slug === o.slug)) continue;
    out.push(o as ProductCard);
  }
  return out.slice(0, RECENT_MAX);
}

let items: ProductCard[] = parse(readJson(KEY));
const listeners = new Set<() => void>();

export const recentlyViewed = {
  get: () => items,
  subscribe(l: () => void) {
    listeners.add(l);
    return () => void listeners.delete(l);
  },
  /** Newest first, one entry per product, at most 12. */
  record(product: ProductCard) {
    const card = toCard(product);
    items = [card, ...items.filter((c) => c.slug !== card.slug)].slice(0, RECENT_MAX);
    writeJson(KEY, items);
    listeners.forEach((l) => l());
  },
  reload() {
    items = parse(readJson(KEY));
    listeners.forEach((l) => l());
  },
};

export function useRecentlyViewed(excludeSlug?: string): ProductCard[] {
  const all = useSyncExternalStore(recentlyViewed.subscribe, recentlyViewed.get, recentlyViewed.get);
  return excludeSlug ? all.filter((c) => c.slug !== excludeSlug) : all;
}
