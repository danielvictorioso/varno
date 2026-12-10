import { afterEach, describe, expect, it, vi } from "vitest";
import { api } from "@/api/client";
import { ApiError } from "@/api/errors";

function mockFetch(res: Response | Error) {
  const fn = vi.fn(() => (res instanceof Error ? Promise.reject(res) : Promise.resolve(res.clone())));
  vi.stubGlobal("fetch", fn);
  return fn;
}

afterEach(() => vi.unstubAllGlobals());

describe("api client", () => {
  it("parses problem+json into ApiError with field errors", async () => {
    mockFetch(
      new Response(JSON.stringify({ title: "Validation failed", status: 400, code: "validation_failed", traceId: "t1", errors: [{ field: "shippingAddress.postalCode", message: "required" }] }), {
        status: 400,
        headers: { "content-type": "application/problem+json" },
      }),
    );
    const err = await api("/checkout", { method: "POST", body: {} }).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ApiError);
    const e = err as ApiError;
    expect(e.status).toBe(400);
    expect(e.code).toBe("validation_failed");
    expect(e.traceId).toBe("t1");
    expect(e.fieldMessage("postalCode")).toBe("Required.");
  });

  it("sends X-Requested-With and credentials on mutations only", async () => {
    const fn = mockFetch(new Response(JSON.stringify({ ok: true }), { status: 200, headers: { "content-type": "application/json" } }));
    await api("/cart/items", { method: "POST", body: { a: 1 } });
    await api("/cart");
    const post = (fn.mock.calls[0] as unknown as [string, RequestInit])[1];
    const get = (fn.mock.calls[1] as unknown as [string, RequestInit])[1];
    expect((post.headers as Record<string, string>)["X-Requested-With"]).toBe("store");
    expect(post.credentials).toBe("include");
    expect((get.headers as Record<string, string>)["X-Requested-With"]).toBeUndefined();
  });

  it("maps network failures to a network_error ApiError", async () => {
    mockFetch(new TypeError("Failed to fetch"));
    const err = (await api("/cart").catch((e: unknown) => e)) as ApiError;
    expect(err.code).toBe("network_error");
    expect(err.status).toBe(0);
  });

  it("falls back for non-json error bodies and returns undefined for 204", async () => {
    mockFetch(new Response("boom", { status: 502, statusText: "Bad Gateway" }));
    const err = (await api("/cart").catch((e: unknown) => e)) as ApiError;
    expect(err.status).toBe(502);
    expect(err.title).toBe("Bad Gateway");
    mockFetch(new Response(null, { status: 204 }));
    expect(await api("/auth/logout", { method: "POST" })).toBeUndefined();
  });
});

describe("friendlyMessage", () => {
  it("hides internal limits and capitalises", async () => {
    const { friendlyMessage } = await import("@/api/errors");
    expect(friendlyMessage("is required (up to 120 characters)")).toBe("This field is required.");
    expect(friendlyMessage("must be 160 characters or fewer")).toBe("Keep this to 160 characters or fewer.");
    expect(friendlyMessage("must be at most 30 characters")).toBe("This is too long.");
    expect(friendlyMessage("must be 12-128 characters")).toBe("Must be 12-128 characters.");
  });
});
