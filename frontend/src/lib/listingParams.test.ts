import { describe, expect, it } from "vitest";
import {
  activeFilterCount,
  centsToDollars,
  clearedFilters,
  dollarsToCents,
  filterChips,
  listingTitle,
  parseListing,
  toApiQuery,
  toSearchParams,
} from "@/lib/listingParams";

const money = (c: number) => `$${c / 100}`;

describe("parseListing", () => {
  it("reads every filter from the URL", () => {
    const f = parseListing(new URLSearchParams("q=steel&category=watches&priceMin=10000&priceMax=90000&material=Steel&material=Titanium&caseSize=39&inStock=1&sort=price_asc"));
    expect(f).toEqual({
      q: "steel",
      category: "watches",
      priceMin: 10000,
      priceMax: 90000,
      material: ["Steel", "Titanium"],
      caseSize: [39],
      inStock: true,
      sort: "price_asc",
    });
  });

  it("ignores malformed values", () => {
    const f = parseListing(new URLSearchParams("priceMin=abc&caseSize=x&caseSize=40&sort=bogus&inStock=maybe&material=Steel&material=Steel"));
    expect(f.priceMin).toBeNull();
    expect(f.caseSize).toEqual([40]);
    expect(f.sort).toBeNull();
    expect(f.inStock).toBe(false);
    expect(f.material).toEqual(["Steel"]);
  });

  it("locks the category when one is given", () => {
    expect(parseListing(new URLSearchParams("category=straps"), "watches").category).toBe("watches");
  });

  it("trims and caps q at 100 characters", () => {
    expect(parseListing(new URLSearchParams(`q=${"a".repeat(150)}`)).q).toHaveLength(100);
    expect(parseListing(new URLSearchParams("q=%20%20steel%20")).q).toBe("steel");
  });
});

describe("toSearchParams", () => {
  it("round-trips and leaves empty values out", () => {
    const text = "q=steel&priceMax=50000&material=Steel&material=Titanium&caseSize=39&caseSize=41&inStock=1&sort=newest";
    expect(toSearchParams(parseListing(new URLSearchParams(text))).toString()).toBe(text);
    expect(toSearchParams(parseListing(new URLSearchParams())).toString()).toBe("");
  });

  it("drops category when it is locked by the route", () => {
    const f = parseListing(new URLSearchParams(), "watches");
    expect(toSearchParams(f, "watches").has("category")).toBe(false);
  });
});

describe("toApiQuery", () => {
  it("sends booleans only when on and keeps repeatable params as arrays", () => {
    const q = toApiQuery(parseListing(new URLSearchParams("material=Steel&material=Titanium&inStock=1")));
    expect(q.material).toEqual(["Steel", "Titanium"]);
    expect(q.inStock).toBe(true);
    expect(toApiQuery(parseListing(new URLSearchParams())).inStock).toBeUndefined();
  });
});

describe("chips and counts", () => {
  const f = parseListing(new URLSearchParams("category=straps&priceMin=5000&priceMax=20000&material=Steel&caseSize=39&inStock=1"));
  const opts = { money, categoryName: () => "Straps" };

  it("builds one chip per active filter", () => {
    const chips = filterChips(f, opts);
    expect(chips.map((c) => c.label)).toEqual(["Straps", "$50 to $200", "Steel", "39 mm", "In stock"]);
  });

  it("hides the category chip when locked and counts price as one filter", () => {
    expect(filterChips(f, { ...opts, lockedCategory: "straps" }).some((c) => c.key === "category")).toBe(false);
    expect(activeFilterCount(f)).toBe(5);
    expect(activeFilterCount(f, "straps")).toBe(4);
  });

  it("each chip removes only its own filter", () => {
    const chips = filterChips(parseListing(new URLSearchParams("material=Steel&material=Titanium")), opts);
    expect(chips[0]?.remove).toEqual({ material: ["Titanium"] });
  });

  it("describes open-ended price ranges", () => {
    expect(filterChips({ ...f, priceMax: null }, opts).find((c) => c.key === "price")?.label).toBe("From $50");
    expect(filterChips({ ...f, priceMin: null }, opts).find((c) => c.key === "price")?.label).toBe("Up to $200");
  });

  it("clears every filter but keeps q and sort", () => {
    const c = clearedFilters({ ...f, q: "steel", sort: "newest" });
    expect(activeFilterCount(c)).toBe(0);
    expect(c.q).toBe("steel");
    expect(c.sort).toBe("newest");
  });
});

describe("prices", () => {
  it("converts dollars typed in the UI to cents", () => {
    expect(dollarsToCents("$1,200")).toBe(120000);
    expect(dollarsToCents("49.5")).toBe(4950);
    expect(dollarsToCents("")).toBeNull();
    expect(dollarsToCents("12.345")).toBeNull();
    expect(dollarsToCents("-5")).toBeNull();
  });
  it("formats cents for the input", () => {
    expect(centsToDollars(120000)).toBe("1200");
    expect(centsToDollars(4950)).toBe("49.50");
    expect(centsToDollars(null)).toBe("");
  });
});

describe("listingTitle", () => {
  it("echoes the query", () => {
    expect(listingTitle(parseListing(new URLSearchParams("q=steel")))).toBe("Results for “steel”");
    expect(listingTitle(parseListing(new URLSearchParams()))).toBe("All products");
  });
});
