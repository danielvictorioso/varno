import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Cart, CartLine } from "@/api/types";
import { ToastProvider } from "@/components/primitives/Toast";
import { withQuantity, withoutLine } from "@/features/cart/cartOps";
import { CART_KEY, useCartActions } from "@/features/cart/useCart";

const line = (id: string, unit: number, qty: number): CartLine => ({
  id,
  variantId: `v-${id}`,
  productSlug: "p",
  productName: "P",
  variantName: "V",
  image: { url: "/x.webp", alt: "x", variantId: null },
  unitPriceCents: unit,
  currentPriceCents: unit,
  quantity: qty,
  available: 5,
  lineTotalCents: unit * qty,
});
const cart: Cart = { id: "c", lines: [line("a", 1000, 1), line("b", 500, 2)], itemCount: 3, subtotalCents: 2000, freeShippingThresholdCents: 25000 };

afterEach(() => vi.unstubAllGlobals());

describe("cartOps", () => {
  it("recomputes totals when quantity changes or a line is removed", () => {
    const q = withQuantity(cart, "a", 3);
    expect(q.itemCount).toBe(5);
    expect(q.subtotalCents).toBe(4000);
    expect(withoutLine(cart, "b").subtotalCents).toBe(1000);
  });
});

describe("optimistic updates", () => {
  const wrapper = (qc: QueryClient) =>
    function W({ children }: { children: ReactNode }) {
      return (
        <QueryClientProvider client={qc}>
          <ToastProvider>{children}</ToastProvider>
        </QueryClientProvider>
      );
    };

  it("updates at once and rolls back when the API rejects", async () => {
    const qc = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
    qc.setQueryData(CART_KEY, cart);
    let release: (r: Response) => void = () => undefined;
    vi.stubGlobal("fetch", vi.fn(() => new Promise<Response>((r) => (release = r))));
    const { result } = renderHook(() => useCartActions(), { wrapper: wrapper(qc) });
    act(() => result.current.setQuantity.mutate({ lineId: "a", quantity: 4 }));
    await waitFor(() => expect(qc.getQueryData<Cart>(CART_KEY)?.itemCount).toBe(6));
    release(new Response(JSON.stringify({ title: "Out of stock", status: 409, code: "out_of_stock", errors: [{ field: "a", message: "x", available: 2 }] }), { status: 409, headers: { "content-type": "application/problem+json" } }));
    await waitFor(() => expect(qc.getQueryData<Cart>(CART_KEY)?.itemCount).toBe(3));
  });
});
