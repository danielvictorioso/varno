import { afterEach, describe, expect, it, vi } from "vitest";
import { allowedTransitions, apiWithEtag, isConcurrentEdit } from "@/api/admin";
import { ApiError } from "@/api/errors";
import { niceMax, nearestIndex, plotSeries, segmentShares } from "@/components/admin/chartScale";
import { centsToDollars, dollarsToCents, emptyForm, indexServerErrors, fieldError, sentence, toInput } from "@/routes/admin/productForm";

afterEach(() => vi.unstubAllGlobals());

describe("allowedTransitions", () => {
  it("offers only the contract moves", () => {
    expect(allowedTransitions("paid")).toEqual(["fulfilled", "cancelled"]);
    expect(allowedTransitions("fulfilled")).toEqual(["shipped", "cancelled"]);
    expect(allowedTransitions("shipped")).toEqual(["delivered"]);
    expect(allowedTransitions("delivered")).toEqual([]);
    expect(allowedTransitions("expired")).toEqual([]);
  });
});

describe("apiWithEtag", () => {
  it("returns the ETag and sends If-Match on writes", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ ok: 1 }), { status: 200, headers: { ETag: '"9"', "Content-Type": "application/json" } }));
    vi.stubGlobal("fetch", fetchMock);
    const r = await apiWithEtag<{ ok: number }>("/admin/products/1", { method: "PUT", body: { a: 1 }, ifMatch: '"8"' });
    expect(r.etag).toBe('"9"');
    const init = fetchMock.mock.calls[0]?.[1] as RequestInit;
    const h = init.headers as Record<string, string>;
    expect(h["If-Match"]).toBe('"8"');
    expect(h["X-Requested-With"]).toBe("store");
  });

  it("maps a concurrent_edit 409 to an ApiError the editor can recognise", async () => {
    const body = { status: 409, code: "concurrent_edit", title: "Edited elsewhere" };
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify(body), { status: 409, headers: { "Content-Type": "application/problem+json" } })));
    const err = await apiWithEtag("/admin/products/1", { method: "PUT", body: {}, ifMatch: '"1"' }).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect(isConcurrentEdit(err)).toBe(true);
    expect(isConcurrentEdit(new ApiError({ status: 409, code: "invalid_status_transition", title: "x" }))).toBe(false);
  });
});

describe("chart scale", () => {
  it("rounds the axis maximum to a clean step", () => {
    expect(niceMax(0)).toBe(1);
    expect(niceMax(651000)).toBe(1000000);
    expect(niceMax(120)).toBe(200);
    expect(niceMax(50)).toBe(50);
  });

  it("plots the line inside the box and closes the area", () => {
    const p = plotSeries([{ date: "a", cents: 0 }, { date: "b", cents: 50 }, { date: "c", cents: 100 }], 300, 100, { top: 10, right: 10, bottom: 10, left: 10 });
    expect(p.points[0]).toMatchObject({ x: 10, y: 90 });
    expect(p.points[2]).toMatchObject({ x: 290, y: 10 });
    expect(p.area.endsWith("Z")).toBe(true);
    expect(nearestIndex(p.points, 160)).toBe(1);
    expect(nearestIndex([], 5)).toBe(-1);
  });

  it("shares add up to 100 and skip empty keys", () => {
    const s = segmentShares({ a: 3, b: 0, c: 1 }, ["a", "b", "c"]);
    expect(s.map((x) => x.key)).toEqual(["a", "c"]);
    expect(s.reduce((t, x) => t + x.pct, 0)).toBeCloseTo(100);
    expect(segmentShares({}, ["a"])).toEqual([]);
  });
});

describe("product form", () => {
  it("converts dollars and cents", () => {
    expect(dollarsToCents("110.50")).toBe(11050);
    expect(dollarsToCents("$7")).toBe(700);
    expect(dollarsToCents("abc")).toBeNull();
    expect(centsToDollars(11050)).toBe("110.50");
  });

  it("validates before sending and builds the request", () => {
    const f = emptyForm("cat-1");
    expect(toInput(f).input).toBeNull();
    f.name = "Test";
    f.slug = "test";
    const v = f.variants[0];
    if (!v) throw new Error("variant");
    v.sku = "t-1";
    v.name = "One";
    v.price = "10";
    const r = toInput(f);
    expect(r.errors).toEqual({});
    expect(r.input?.variants[0]).toMatchObject({ sku: "t-1", priceCents: 1000, stockOnHand: 0, compareAtCents: null });
  });

  it("refuses stock below the reserved count", () => {
    const f = emptyForm("cat-1");
    f.name = "T";
    f.slug = "t";
    const v = f.variants[0];
    if (!v) throw new Error("variant");
    Object.assign(v, { sku: "s", name: "n", price: "1", stockOnHand: "1", stockReserved: 2 });
    expect(toInput(f).errors["variants[0].stockOnHand"]).toMatch(/reserved/);
  });

  it("matches server field errors on the right row, ignoring case", () => {
    const map = indexServerErrors([{ field: "Variants[1].Sku", message: "is already used by another variant" }]);
    expect(fieldError(map, "variants[1].sku")).toBe("This field is already used by another variant.");
    expect(sentence("Name is required")).toBe("Name is required.");
  });
});
