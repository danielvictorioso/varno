import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";

import { MemoryRouter, Route, Routes } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ProductDetail } from "@/api/types";
import { ToastProvider } from "@/components/primitives/Toast";
import { CartUiProvider } from "@/features/cart/CartUi";
import { CollectionPage } from "@/routes/collections/CollectionPage";
import { CompareTable } from "@/routes/compare/ComparePage";

afterEach(() => vi.unstubAllGlobals());

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
const product = (slug: string, specs: ProductDetail["specs"], price = 100000): ProductDetail => ({
  id: slug,
  slug,
  name: slug,
  tagline: "",
  kind: "watch",
  category: { id: "c", slug: "watches", name: "Watches" },
  fromPriceCents: price,
  compareAtCents: null,
  image: null,
  ratingAvg: 0,
  ratingCount: 0,
  inStock: true,
  description: "",
  specs,
  model: { type: "watch" },
  variants: [],
  images: [],
});

function wrap(ui: React.ReactNode, route = "/") {
  return render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <ToastProvider>
        <CartUiProvider>
          <MemoryRouter initialEntries={[route]}>{ui}</MemoryRouter>
        </CartUiProvider>
      </ToastProvider>
    </QueryClientProvider>,
  );
}

describe("compare table", () => {
  const a = product("alpha", { material: "Steel", caseSizeMm: 39, lugWidthMm: 20 });
  const b = product("beta", { material: "Steel", caseSizeMm: 41, lugWidthMm: 22 });

  it("marks differing rows and leaves equal rows muted", () => {
    wrap(<CompareTable products={[a, b]} onRemove={() => undefined} />);
    const rowOf = (label: string) => screen.getByRole("rowheader", { name: label }).closest('[role="row"]') as HTMLElement;
    expect(rowOf("Case size (mm)")).toHaveClass("cmp__row--diff");
    expect(rowOf("Lug width")).toHaveClass("cmp__row--diff");
    expect(within(rowOf("Lug width")).getByText("22 mm")).toBeInTheDocument();
    expect(rowOf("Material")).not.toHaveClass("cmp__row--diff");
  });

  it("hides equal rows when only differences are shown", async () => {
    wrap(<CompareTable products={[a, b]} onRemove={() => undefined} />);
    fireEvent.click(screen.getByRole("switch", { name: "Show only differences" }));
    expect(screen.queryByRole("rowheader", { name: "Material" })).toBeNull();
    expect(screen.getByRole("rowheader", { name: "Lug width" })).toBeInTheDocument();
  });

  it("says so when nothing differs", async () => {
    wrap(<CompareTable products={[a, { ...a, slug: "gamma", name: "gamma" }]} onRemove={() => undefined} />);
    fireEvent.click(screen.getByRole("switch", { name: "Show only differences" }));
    expect(screen.getByText("These products have identical specifications.")).toBeInTheDocument();
  });
});

describe("collection page", () => {
  it("shows a designed 404 for an unknown slug", async () => {
    vi.stubGlobal("fetch", vi.fn(() => Promise.resolve(json({ status: 404, code: "not_found", title: "Not found", detail: "That collection does not exist." }, 404))));
    wrap(
      <Routes>
        <Route path="/collections/:slug" element={<CollectionPage />} />
      </Routes>,
      "/collections/nope",
    );
    await waitFor(() => expect(screen.getByRole("heading", { name: /couldn.t find that collection/i })).toBeInTheDocument());
    expect(screen.getByRole("link", { name: "All collections" })).toHaveAttribute("href", "/collections");
  });
});
