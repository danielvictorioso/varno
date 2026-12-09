import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ProductCard } from "@/api/types";
import { COMPARE_MAX, compareStore } from "@/features/catalog/compareStore";
import { RECENT_MAX, recentlyViewed } from "@/features/catalog/recentlyViewed";

const item = (slug: string) => ({ slug, name: slug.toUpperCase(), kind: "watch", image: null });
const card = (slug: string): ProductCard => ({
  id: `id-${slug}`,
  slug,
  name: slug,
  tagline: "t",
  kind: "watch",
  category: { id: "c", slug: "watches", name: "Watches" },
  fromPriceCents: 10000,
  compareAtCents: null,
  image: null,
  ratingAvg: 0,
  ratingCount: 0,
  inStock: true,
});

beforeEach(() => {
  window.localStorage.clear();
  compareStore.reload();
  recentlyViewed.reload();
});
afterEach(() => vi.restoreAllMocks());

describe("compare tray store", () => {
  it("holds at most three products and flags the fourth", () => {
    expect(compareStore.add(item("a"))).toBe(true);
    expect(compareStore.add(item("b"))).toBe(true);
    expect(compareStore.add(item("c"))).toBe(true);
    expect(compareStore.add(item("d"))).toBe(false);
    expect(compareStore.get().items.map((i) => i.slug)).toEqual(["a", "b", "c"]);
    expect(compareStore.get().full).toBe(true);
    expect(COMPARE_MAX).toBe(3);
    compareStore.remove("a");
    expect(compareStore.get().full).toBe(false);
    expect(compareStore.add(item("d"))).toBe(true);
  });

  it("ignores a repeated add", () => {
    compareStore.add(item("a"));
    compareStore.add(item("a"));
    expect(compareStore.get().items).toHaveLength(1);
  });

  it("persists across a reload and clears", () => {
    compareStore.add(item("a"));
    compareStore.add(item("b"));
    compareStore.reload();
    expect(compareStore.get().items.map((i) => i.slug)).toEqual(["a", "b"]);
    compareStore.clear();
    compareStore.reload();
    expect(compareStore.get().items).toEqual([]);
  });

  it("keeps working in memory when localStorage throws on read and write", () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("quota");
    });
    expect(() => compareStore.reload()).not.toThrow();
    expect(compareStore.get().items).toEqual([]);
    expect(() => compareStore.add(item("a"))).not.toThrow();
    expect(compareStore.get().items).toHaveLength(1);
  });

  it("drops corrupt or oversized stored data", () => {
    window.localStorage.setItem("varno.compare", "{not json");
    compareStore.reload();
    expect(compareStore.get().items).toEqual([]);
    window.localStorage.setItem("varno.compare", JSON.stringify([item("a"), item("b"), item("c"), item("d"), { nope: 1 }]));
    compareStore.reload();
    expect(compareStore.get().items.map((i) => i.slug)).toEqual(["a", "b", "c"]);
  });
});

describe("recently viewed", () => {
  it("lists the newest first and moves a revisit to the front", () => {
    recentlyViewed.record(card("a"));
    recentlyViewed.record(card("b"));
    recentlyViewed.record(card("c"));
    recentlyViewed.record(card("a"));
    expect(recentlyViewed.get().map((c) => c.slug)).toEqual(["a", "c", "b"]);
  });

  it("caps the list at twelve, dropping the oldest", () => {
    for (let i = 0; i < 15; i++) recentlyViewed.record(card(`p${i}`));
    const slugs = recentlyViewed.get().map((c) => c.slug);
    expect(slugs).toHaveLength(RECENT_MAX);
    expect(slugs[0]).toBe("p14");
    expect(slugs).not.toContain("p0");
    recentlyViewed.reload();
    expect(recentlyViewed.get()).toHaveLength(RECENT_MAX);
  });

  it("survives a throwing localStorage", () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("quota");
    });
    expect(() => recentlyViewed.reload()).not.toThrow();
    expect(() => recentlyViewed.record(card("a"))).not.toThrow();
    expect(recentlyViewed.get().map((c) => c.slug)).toEqual(["a"]);
  });

  it("stores only card fields", () => {
    recentlyViewed.record({ ...card("a"), specs: { big: 1 }, variants: [] } as unknown as ProductCard);
    expect(Object.keys(JSON.parse(window.localStorage.getItem("varno.recent") ?? "[]")[0])).not.toContain("specs");
  });
});
