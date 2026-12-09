import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import { App } from "@/App";
import { ToastProvider } from "@/components/primitives/Toast";
import { CartUiProvider } from "@/features/cart/CartUi";

afterEach(() => vi.unstubAllGlobals());

describe("App shell", () => {
  it("renders the wordmark in the header and a skip link", () => {
    vi.stubGlobal("fetch", vi.fn(() => new Promise(() => undefined)));
    render(
      <QueryClientProvider client={new QueryClient()}>
        <MemoryRouter>
          <ToastProvider>
            <CartUiProvider>
              <App />
            </CartUiProvider>
          </ToastProvider>
        </MemoryRouter>
      </QueryClientProvider>,
    );
    expect(screen.getByRole("banner")).toHaveTextContent("Varno");
    expect(screen.getByRole("link", { name: "Skip to content" })).toHaveAttribute("href", "#main");
  });
});
