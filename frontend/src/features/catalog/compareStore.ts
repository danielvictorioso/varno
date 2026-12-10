import { useSyncExternalStore } from "react";
import { readJson, writeJson } from "@/features/catalog/storage";

export const COMPARE_MAX = 3;
const KEY = "varno.compare";

export type CompareItem = { slug: string; name: string; image: { url: string; alt: string } | null; kind: string };

function parse(raw: unknown): CompareItem[] {
  if (!Array.isArray(raw)) return [];
  const out: CompareItem[] = [];
  for (const r of raw) {
    if (!r || typeof r !== "object") continue;
    const o = r as Record<string, unknown>;
    if (typeof o.slug !== "string" || typeof o.name !== "string" || out.some((i) => i.slug === o.slug)) continue;
    const img = o.image as Record<string, unknown> | null | undefined;
    out.push({
      slug: o.slug,
      name: o.name,
      kind: typeof o.kind === "string" ? o.kind : "",
      image: img && typeof img.url === "string" ? { url: img.url, alt: typeof img.alt === "string" ? img.alt : "" } : null,
    });
  }
  return out.slice(0, COMPARE_MAX);
}

export type CompareState = { items: CompareItem[]; full: boolean };

let state: CompareState = { items: parse(readJson(KEY)), full: false };
const listeners = new Set<() => void>();

function set(next: CompareState) {
  state = next;
  listeners.forEach((l) => l());
}

export const compareStore = {
  get: () => state,
  subscribe(l: () => void) {
    listeners.add(l);
    return () => void listeners.delete(l);
  },
  has: (slug: string) => state.items.some((i) => i.slug === slug),
  /** False when the tray already holds three: the tray then shows its message. */
  add(item: CompareItem): boolean {
    if (state.items.some((i) => i.slug === item.slug)) return true;
    if (state.items.length >= COMPARE_MAX) {
      set({ ...state, full: true });
      return false;
    }
    const items = [...state.items, item];
    writeJson(KEY, items);
    set({ items, full: false });
    return true;
  },
  remove(slug: string) {
    const items = state.items.filter((i) => i.slug !== slug);
    writeJson(KEY, items);
    set({ items, full: false });
  },
  clear() {
    writeJson(KEY, []);
    set({ items: [], full: false });
  },
  dismissNotice() {
    if (state.full) set({ ...state, full: false });
  },
  /** Tests: re-read storage as a fresh page load would. */
  reload() {
    set({ items: parse(readJson(KEY)), full: false });
  },
};

export function useCompareState(): CompareState {
  return useSyncExternalStore(compareStore.subscribe, compareStore.get, compareStore.get);
}
