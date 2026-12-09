import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Listing } from "@/routes/search/Listing";

afterEach(() => vi.unstubAllGlobals());

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
const facets = { materials: [], caseSizes: [], priceRange: { min: 10000, max: 90000 } };

function renderAt(url: string, fetchMock: ReturnType<typeof vi.fn>) {
  vi.stubGlobal("fetch", fetchMock);
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter initialEntries={[url]}>
        <Listing title={() => "All products"} />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe("Listing price range", () => {
  it("sends no products request while the minimum is above the maximum and says why", async () => {
    const fetchMock = vi.fn((url: string) => Promise.resolve(url.includes("/categories") ? json([]) : json({ items: [], nextCursor: null, total: 0, facets })));
    const mm = window.matchMedia;
    window.matchMedia = ((q: string) => ({ ...mm(q), matches: true })) as typeof window.matchMedia;
    renderAt("/search?priceMin=90000&priceMax=10000", fetchMock);
    expect(await screen.findByText("Check the price range")).toBeInTheDocument();
    expect(screen.getAllByText("The minimum is above the maximum.").length).toBeGreaterThan(0);
    expect(fetchMock.mock.calls.some(([u]) => String(u).includes("/products"))).toBe(false);
    window.matchMedia = mm;
  });

  it("shows the API's field message and no Retry for a 400", async () => {
    const problem = { status: 400, code: "validation_failed", title: "The request is not valid", errors: [{ field: "q", message: "must be at most 100 characters" }] };
    const fetchMock = vi.fn((url: string) => Promise.resolve(url.includes("/categories") ? json([]) : json(problem, 400)));
    renderAt("/search?q=abc", fetchMock);
    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent("The request is not valid"));
    expect(screen.queryByRole("button", { name: "Retry" })).toBeNull();
    expect(screen.getByRole("button", { name: "Clear filters" })).toBeInTheDocument();
  });
});
