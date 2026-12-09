import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ToastProvider } from "@/components/primitives/Toast";
import { Reviews } from "@/components/reviews/Reviews";

afterEach(() => vi.unstubAllGlobals());

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
const dist = { "1": 0, "2": 0, "3": 0, "4": 0, "5": 0 };

function setup() {
  const posted: { title: string }[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn((_url: string, init?: RequestInit) => {
      if (init?.method === "POST") {
        const body = JSON.parse(String(init.body)) as { title: string };
        posted.push(body);
        return Promise.resolve(json({ id: "r1", rating: 5, title: body.title, body: "x", authorName: "You", createdAt: "2026-01-01T00:00:00Z" }, 201));
      }
      const items = posted.map((p, i) => ({ id: `r${i + 1}`, rating: 5, title: p.title, body: "Body text that is long enough.", authorName: "You", createdAt: "2026-01-01T00:00:00Z" }));
      const summary = { avg: items.length ? 5 : 0, count: items.length, distribution: { ...dist, "5": items.length } };
      return Promise.resolve(json({ items, nextCursor: null, summary, viewer: { canReview: items.length === 0, reason: items.length ? "review_exists" : null } }));
    }),
  );
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter>
        <ToastProvider>
          <Reviews slug="harbor-39" />
        </ToastProvider>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe("Reviews focus", () => {
  it("moves focus into the form, to the first invalid field, back on cancel, and onto the posted review", async () => {
    setup();
    const trigger = await screen.findByRole("button", { name: "Write a review" });
    fireEvent.click(trigger);
    expect(screen.getByRole("radio", { name: "1 star" })).toHaveFocus();

    fireEvent.click(screen.getByRole("button", { name: "Post review" }));
    await waitFor(() => expect(screen.getByRole("radio", { name: "1 star" })).toHaveFocus());

    fireEvent.click(screen.getByRole("radio", { name: "5 stars" }));
    fireEvent.click(screen.getByRole("button", { name: "Post review" }));
    await waitFor(() => expect(screen.getByLabelText("Title")).toHaveFocus());

    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Write a review" })).toHaveFocus());

    fireEvent.click(screen.getByRole("button", { name: "Write a review" }));
    fireEvent.click(screen.getByRole("radio", { name: "5 stars" }));
    fireEvent.change(screen.getByLabelText("Title"), { target: { value: "Easy to live with" } });
    fireEvent.change(screen.getByLabelText("Review", { exact: true }), { target: { value: "Slim, light and the dial reads well in any light." } });
    fireEvent.click(screen.getByRole("button", { name: "Post review" }));
    await waitFor(() => {
      const active = document.activeElement as HTMLElement;
      expect(active.closest(".review")).not.toBeNull();
      expect(active).toHaveTextContent("Easy to live with");
    });
  });
});
