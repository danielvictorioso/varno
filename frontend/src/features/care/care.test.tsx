import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Address, Cart, Order, ReturnRequest } from "@/api/types";
import { ToastProvider } from "@/components/primitives/Toast";
import { WishlistHeart } from "@/components/product/WishlistHeart";
import { orderSteps, returnSteps } from "@/features/care/steps";
import { Timeline } from "@/features/care/Timeline";
import { CheckoutPage } from "@/routes/checkout/CheckoutPage";
import { buildReturnBody, clampQuantities, ReturnFlowPage } from "@/routes/orders/ReturnFlowPage";

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
const problem = (status: number, code: string, title: string) => new Response(JSON.stringify({ status, code, title }), { status, headers: { "content-type": "application/problem+json" } });
const user = { id: "u1", email: "marisol@varno.test", displayName: "Daniel", roles: ["customer"] };

type Call = { method: string; path: string; body: unknown; headers: Record<string, string> };
type Handler = (call: Call) => Response | Promise<Response>;
function stubApi(routes: Record<string, Handler>) {
  const calls: Call[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn((url: string, init?: RequestInit) => {
      const method = init?.method ?? "GET";
      const path = url.replace("/api/v1", "").split("?")[0] as string;
      const call: Call = { method, path, body: init?.body ? JSON.parse(String(init.body)) : undefined, headers: (init?.headers ?? {}) as Record<string, string> };
      calls.push(call);
      const h = routes[`${method} ${path}`];
      return Promise.resolve(h ? h(call) : json({ items: [], nextCursor: null }));
    }),
  );
  return calls;
}

function renderAt(path: string, ui: React.ReactNode) {
  return render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter initialEntries={[path]}>
        <ToastProvider>{ui}</ToastProvider>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

const future = new Date(Date.now() + 10 * 86_400_000).toISOString();
const order = (over: Partial<Order> = {}): Order => ({
  id: "o1",
  number: "VN-1001",
  status: "delivered",
  totalCents: 50000,
  itemCount: 3,
  createdAt: "2026-11-01T10:00:00Z",
  email: "marisol@varno.test",
  items: [
    { id: "i1", sku: "W-1", productSlug: "w", productName: "Field watch", variantName: "Steel", image: null, unitPriceCents: 20000, quantity: 2, lineTotalCents: 40000, returnableQuantity: 2 },
    { id: "i2", sku: "S-1", productSlug: "s", productName: "Strap", variantName: "Black", image: null, unitPriceCents: 10000, quantity: 1, lineTotalCents: 10000, returnableQuantity: 0 },
  ],
  shippingAddress: { fullName: "Daniel", line1: "1 Main St", city: "Austin", region: "TX", postalCode: "78701", country: "US" },
  shippingMethod: "standard",
  subtotalCents: 50000,
  shippingCents: 0,
  taxCents: 0,
  events: [{ status: "paid", note: null, createdAt: "2026-11-01T10:00:00Z" }],
  reservationExpiresAt: null,
  paidAt: "2026-11-01T10:00:00Z",
  refundedCents: 0,
  shipment: null,
  returns: [],
  returnableUntil: future,
  ...over,
});

beforeEach(() => localStorage.setItem("varno.session", "1"));
afterEach(() => {
  vi.unstubAllGlobals();
  localStorage.clear();
  sessionStorage.clear();
});

describe("wishlist heart", () => {
  it("flips at once and rolls back with a toast when the API refuses", async () => {
    let fail: () => void = () => undefined;
    stubApi({
      "GET /auth/me": () => json(user),
      "GET /wishlist/ids": () => json([]),
      "PUT /wishlist/p1": () => new Promise<Response>((resolve) => (fail = () => resolve(problem(500, "server_error", "Boom")))),
    });
    renderAt("/", <WishlistHeart productId="p1" name="Field watch" />);
    const heart = await screen.findByRole("button", { name: "Save Field watch to wishlist" });
    await waitFor(() => expect(heart).toHaveAttribute("aria-pressed", "false"));
    fireEvent.click(heart);
    expect(await screen.findByRole("button", { name: "Remove Field watch from wishlist" })).toHaveAttribute("aria-pressed", "true");
    fail();
    expect(await screen.findByText(/Couldn't save that piece/)).toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole("button", { name: "Save Field watch to wishlist" })).toHaveAttribute("aria-pressed", "false"));
  });

  it("paints saved products from the shared ids query and removes with DELETE", async () => {
    const calls = stubApi({ "GET /auth/me": () => json(user), "GET /wishlist/ids": () => json(["p1"]), "DELETE /wishlist/p1": () => new Response(null, { status: 204 }) });
    renderAt("/", <WishlistHeart productId="p1" name="Field watch" />);
    fireEvent.click(await screen.findByRole("button", { name: "Remove Field watch from wishlist" }));
    await waitFor(() => expect(calls.some((c) => c.method === "DELETE" && c.path === "/wishlist/p1")).toBe(true));
  });

  it("offers guests a sign-in popover that returns to the same page", async () => {
    localStorage.clear();
    const calls = stubApi({});
    renderAt("/p/field-watch?x=1", <WishlistHeart productId="p1" name="Field watch" />);
    const heart = await screen.findByRole("button", { name: "Save Field watch to wishlist" });
    await waitFor(() => {
      fireEvent.click(heart);
      expect(screen.getByRole("link", { name: "Sign in" })).toBeInTheDocument();
    });
    const link = await screen.findByRole("link", { name: "Sign in" });
    expect(link).toHaveAttribute("href", "/signin?next=%2Fp%2Ffield-watch%3Fx%3D1");
    expect(calls.some((c) => c.path.startsWith("/wishlist"))).toBe(false);
  });
});

describe("timeline", () => {
  it("fills done steps, marks the current one with the sweep and leaves future steps hollow", () => {
    const o = order({
      status: "shipped",
      shipment: {
        carrier: "ups",
        trackingNumber: "1Z999",
        trackingUrl: "https://example.test/t",
        estimatedDelivery: "2026-12-20T00:00:00Z",
        events: [
          { status: "label_created", location: null, note: null, occurredAt: "2026-12-01T10:00:00Z" },
          { status: "in_transit", location: "Memphis, TN", note: null, occurredAt: "2026-12-02T10:00:00Z" },
        ],
      },
    });
    const { container } = render(<Timeline steps={orderSteps(o)} label="Order progress" />);
    const steps = [...container.querySelectorAll("li")];
    expect(steps.map((s) => s.className.match(/trk__step--(done|current|future)/)?.[1])).toEqual(["done", "current", "future", "future"]);
    expect(steps[1]?.querySelector(".trk__arc")).not.toBeNull();
    expect(steps[0]?.querySelector(".trk__arc")).toBeNull();
    expect(steps[1]).toHaveAttribute("aria-current", "step");
    expect(steps[3]).toHaveTextContent("Expected 20 Dec");
  });

  it("marks an exception step and finishes every step when delivered", () => {
    const events = [
      { status: "in_transit" as const, location: null, note: null, occurredAt: "2026-12-02T10:00:00Z" },
      { status: "exception" as const, location: null, note: "Address check", occurredAt: "2026-12-03T10:00:00Z" },
      { status: "delivered" as const, location: null, note: null, occurredAt: "2026-12-04T10:00:00Z" },
    ];
    const steps = orderSteps(order({ shipment: { carrier: "ups", trackingNumber: "x", trackingUrl: "https://e.test", estimatedDelivery: null, events } }));
    expect(steps.some((s) => s.exception)).toBe(true);
    expect(steps.every((s) => s.state === "done")).toBe(true);
  });

  it("builds a return's status history", () => {
    const base: ReturnRequest = { id: "r1", number: "RT-1", orderNumber: "VN-1001", status: "approved", reason: "other", note: null, resolutionNote: null, items: [], refundCents: 0, createdAt: "2026-12-01T00:00:00Z", updatedAt: "2026-12-02T00:00:00Z" };
    expect(returnSteps(base).map((s) => s.state)).toEqual(["done", "current", "future", "future"]);
    expect(returnSteps({ ...base, status: "refunded" }).every((s) => s.state === "done")).toBe(true);
  });
});

describe("return flow", () => {
  const renderFlow = (o: Order) =>
    renderAt("/orders/VN-1001/return", <Routes><Route path="/orders/:number/return" element={<ReturnFlowPage />} /></Routes>) && o;

  it("caps quantities at what is left to return and clamps the request body", () => {
    const o = order();
    expect(clampQuantities(o, { i1: 5, i2: 1 })).toEqual({ i1: 2 });
    expect(buildReturnBody(o, { i1: 1 }, "damaged", "  cracked  ")).toEqual({ reason: "damaged", note: "cracked", items: [{ orderItemId: "i1", quantity: 1 }] });
    expect(buildReturnBody(o, { i1: 1 }, "other", " ")).toEqual({ reason: "other", items: [{ orderItemId: "i1", quantity: 1 }] });
  });

  it("stops the stepper at returnableQuantity and submits once with an Idempotency-Key", async () => {
    const ret: ReturnRequest = { id: "r1", number: "RT-1", orderNumber: "VN-1001", status: "requested", reason: "wrong_size", note: null, resolutionNote: null, items: [], refundCents: 0, createdAt: "2026-12-01T00:00:00Z", updatedAt: "2026-12-01T00:00:00Z" };
    const calls = stubApi({ "GET /auth/me": () => json(user), "GET /orders/VN-1001": () => json(order()), "POST /orders/VN-1001/returns": () => json(ret, 201) });
    renderFlow(order());
    const submit = await screen.findByRole("button", { name: "Submit return request" });
    expect(submit).toBeDisabled();
    const group = screen.getByRole("group", { name: "Quantity to return for Field watch" });
    const more = within(group).getByRole("button", { name: /more/ });
    fireEvent.click(more);
    fireEvent.click(more);
    expect(within(group).getByRole("status")).toHaveTextContent("2");
    expect(more).toBeDisabled();
    expect(screen.queryByRole("group", { name: "Quantity to return for Strap" })).not.toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Reason"), { target: { value: "wrong_size" } });
    await waitFor(() => expect(submit).toBeEnabled());
    fireEvent.click(submit);
    expect(await screen.findByText("Return requested")).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 1, name: "RT-1" })).toBeInTheDocument();
    const post = calls.filter((c) => c.method === "POST");
    expect(post).toHaveLength(1);
    expect(post[0]?.body).toEqual({ reason: "wrong_size", items: [{ orderItemId: "i1", quantity: 2 }] });
    expect(post[0]?.headers["Idempotency-Key"]).toMatch(/^[0-9a-f-]{36}$/);
  });

  it("shows the confirmation after a double click, even when the order refetches as not returnable", async () => {
    const ret: ReturnRequest = { id: "r1", number: "RT-1", orderNumber: "VN-1001", status: "requested", reason: "damaged", note: null, resolutionNote: null, items: [], refundCents: 0, createdAt: "2026-12-01T00:00:00Z", updatedAt: "2026-12-01T00:00:00Z" };
    let posted = false;
    const calls = stubApi({
      "GET /auth/me": () => json(user),
      "GET /orders/VN-1001": () => json(posted ? order({ items: order().items.map((i) => ({ ...i, returnableQuantity: 0 })) }) : order()),
      "POST /orders/VN-1001/returns": () => {
        if (posted) return problem(409, "return_not_allowed", "Not allowed");
        posted = true;
        return json(ret, 201);
      },
    });
    renderFlow(order());
    const submit = await screen.findByRole("button", { name: "Submit return request" });
    fireEvent.click(within(screen.getByRole("group", { name: "Quantity to return for Field watch" })).getByRole("button", { name: /more/ }));
    fireEvent.change(screen.getByLabelText("Reason"), { target: { value: "damaged" } });
    await waitFor(() => expect(submit).toBeEnabled());
    fireEvent.click(submit);
    fireEvent.click(submit);
    expect(await screen.findByText("Return requested")).toBeInTheDocument();
    expect(screen.queryByText("This order can't be returned")).not.toBeInTheDocument();
    expect(calls.filter((c) => c.method === "POST")).toHaveLength(1);
  });

  it("explains return_not_allowed in place and uses a new key on the next try", async () => {
    const calls = stubApi({
      "GET /auth/me": () => json(user),
      "GET /orders/VN-1001": () => json(order()),
      "POST /orders/VN-1001/returns": () => problem(409, "return_not_allowed", "Not allowed"),
    });
    renderFlow(order());
    const submit = await screen.findByRole("button", { name: "Submit return request" });
    fireEvent.click(within(screen.getByRole("group", { name: "Quantity to return for Field watch" })).getByRole("button", { name: /more/ }));
    fireEvent.change(screen.getByLabelText("Reason"), { target: { value: "damaged" } });
    fireEvent.click(submit);
    expect(await screen.findByText(/This return can't go ahead/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Submit return request" }));
    await waitFor(() => expect(calls.filter((c) => c.method === "POST")).toHaveLength(2));
    const keys = calls.filter((c) => c.method === "POST").map((c) => c.headers["Idempotency-Key"]);
    expect(keys[0]).not.toBe(keys[1]);
  });

  it("says why a not yet delivered order cannot be returned", async () => {
    stubApi({ "GET /auth/me": () => json(user), "GET /orders/VN-1001": () => json(order({ status: "shipped", returnableUntil: null })) });
    renderFlow(order());
    expect(await screen.findByText("Returns open once an order has been delivered.")).toBeInTheDocument();
  });
});

describe("checkout saved addresses", () => {
  const cart: Cart = {
    id: "c1",
    lines: [{ id: "l1", variantId: "v1", productSlug: "w", productName: "Field watch", variantName: "Steel", image: null, unitPriceCents: 20000, currentPriceCents: 20000, quantity: 1, available: 5, lineTotalCents: 20000 }],
    itemCount: 1,
    subtotalCents: 20000,
    freeShippingThresholdCents: 25000,
  };
  const addr = (id: string, over: Partial<Address> = {}): Address => ({ id, label: null, isDefaultShipping: false, fullName: `Person ${id}`, line1: `${id} Main St`, city: "Austin", region: "TX", postalCode: "78701", country: "US", ...over });

  it("preselects the default address, hides the form, and sends that address", async () => {
    const calls = stubApi({
      "GET /auth/me": () => json(user),
      "GET /cart": () => json(cart),
      "GET /account/addresses": () => json([addr("a1", { isDefaultShipping: true, line2: "Apt 2", phone: "555" }), addr("a2")]),
      "POST /checkout": () => json({ orderId: "o", number: "VN-2", accessToken: "t", totalCents: 21200, provider: "fake", clientSecret: null, publishableKey: null, reservationExpiresAt: new Date(Date.now() + 600_000).toISOString() }),
    });
    renderAt("/checkout", <CheckoutPage />);
    const def = await screen.findByRole("radio", { name: /Person a1/ });
    expect(def).toBeChecked();
    expect(screen.queryByLabelText("Full name")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Continue to payment" }));
    await waitFor(() => expect(calls.some((c) => c.path === "/checkout")).toBe(true));
    expect(calls.find((c) => c.path === "/checkout")?.body).toMatchObject({
      email: "marisol@varno.test",
      shippingAddress: { fullName: "Person a1", line1: "a1 Main St", line2: "Apt 2", phone: "555", city: "Austin", region: "TX", postalCode: "78701", country: "US" },
    });
  });

  it("reveals the form for a different address, and guests see only the form", async () => {
    stubApi({ "GET /auth/me": () => json(user), "GET /cart": () => json(cart), "GET /account/addresses": () => json([addr("a1", { isDefaultShipping: true })]) });
    const first = renderAt("/checkout", <CheckoutPage />);
    fireEvent.click(await screen.findByRole("radio", { name: "Use a different address" }));
    expect(await screen.findByLabelText("Full name")).toBeInTheDocument();
    first.unmount();
    localStorage.clear();
    stubApi({ "GET /cart": () => json(cart) });
    renderAt("/checkout", <CheckoutPage />);
    expect(await screen.findByLabelText("Full name")).toBeInTheDocument();
    expect(screen.queryByRole("radiogroup", { name: "Saved addresses" })).not.toBeInTheDocument();
  });
});
