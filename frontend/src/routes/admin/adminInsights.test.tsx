import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Analytics, AuditEntry } from "@/api/adminInsights";
import { groupByDay, kpiDelta, entityLink } from "@/components/admin/insights";
import { AdminRoleProvider, type AdminRole } from "@/components/admin/role";
import { ToastProvider } from "@/components/primitives/Toast";
import { AdminOnlyRoute } from "@/routes/admin/AdminOnlyRoute";
import { AnalyticsPage } from "@/routes/admin/AnalyticsPage";
import { AuditPage } from "@/routes/admin/AuditPage";
import { TeamPage } from "@/routes/admin/TeamPage";

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": status >= 400 ? "application/problem+json" : "application/json" } });
}

function wrap(ui: React.ReactNode, role: AdminRole = "admin", path = "/admin") {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <ToastProvider>
        <MemoryRouter initialEntries={[path]}>
          <AdminRoleProvider role={role}>{ui}</AdminRoleProvider>
        </MemoryRouter>
      </ToastProvider>
    </QueryClientProvider>,
  );
}

let fetchMock: ReturnType<typeof vi.fn>;
beforeEach(() => {
  fetchMock = vi.fn();
  vi.stubGlobal("fetch", fetchMock);
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      disconnect() {}
      unobserve() {}
    },
  );
});
afterEach(() => vi.unstubAllGlobals());

const totals = (over: Partial<Analytics["totals"]> = {}): Analytics["totals"] => ({ revenueCents: 100000, orders: 10, aovCents: 10000, refundedCents: 0, returnRate: 0.05, newCustomers: 4, ...over });
const analytics = (range: Analytics["range"], over: Partial<Analytics> = {}): Analytics => ({
  range,
  totals: totals(),
  previous: totals({ revenueCents: 80000, orders: 10 }),
  revenueSeries: [
    { date: "2026-12-07", cents: 20000, orders: 2 },
    { date: "2026-12-08", cents: 0, orders: 0 },
    { date: "2026-12-09", cents: 80000, orders: 8 },
  ],
  topProducts: [{ productId: "p1", name: "Meridian GMT", units: 3, cents: 90000 }],
  byCategory: [{ slug: "watch", name: "Watches", cents: 90000 }],
  statusMix: { pending_payment: 0, paid: 1, fulfilled: 0, shipped: 0, delivered: 9, cancelled: 0, expired: 0 },
  ...over,
});

describe("kpiDelta", () => {
  it("signs rises and falls with one decimal and an arrow", () => {
    expect(kpiDelta("revenueCents", 112400, 100000)).toMatchObject({ text: "+12.4%", tone: "good", arrow: "up" });
    expect(kpiDelta("revenueCents", 90000, 100000)).toMatchObject({ text: "-10.0%", tone: "bad", arrow: "down" });
  });

  it("flips the colour for refunds and return rate, where a rise is bad", () => {
    expect(kpiDelta("refundedCents", 150, 100)).toMatchObject({ text: "+50.0%", tone: "bad", arrow: "up" });
    expect(kpiDelta("returnRate", 0.02, 0.04)).toMatchObject({ text: "-50.0%", tone: "good", arrow: "down" });
  });

  it("has no percentage without a previous figure, and treats a rounded zero as flat", () => {
    expect(kpiDelta("orders", 5, 0)).toMatchObject({ text: "None in the previous period", tone: "none", arrow: null });
    expect(kpiDelta("orders", 0, 0)).toMatchObject({ text: "No change", tone: "none", arrow: null });
    expect(kpiDelta("orders", 100001, 100000)).toMatchObject({ text: "0.0%", tone: "flat", arrow: null });
  });
});

describe("analytics page", () => {
  it("renders six KPIs with deltas and re-queries when the range changes", async () => {
    fetchMock.mockImplementation(async (url: string) => (String(url).includes("range=90d") ? json(analytics("90d")) : json(analytics("30d"))));
    wrap(<AnalyticsPage />);
    await screen.findByText("Average order");
    for (const label of ["Revenue", "Orders", "Average order", "Refunded", "Return rate", "New customers"]) {
      expect(screen.getAllByText(label).length).toBeGreaterThan(0);
    }
    expect(screen.getByText("+25.0%")).toBeInTheDocument();
    expect(String(fetchMock.mock.calls[0]?.[0])).toContain("range=30d");

    fireEvent.click(screen.getByRole("button", { name: "90 days" }));
    await waitFor(() => expect(fetchMock.mock.calls.some((c) => String(c[0]).includes("range=90d"))).toBe(true));
    expect(screen.getByRole("button", { name: "90 days" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: "30 days" })).toHaveAttribute("aria-pressed", "false");
  });

  it("keeps the last data while the next range loads", async () => {
    let release: (r: Response) => void = () => undefined;
    fetchMock.mockImplementation((url: string) => (String(url).includes("range=12m") ? new Promise<Response>((r) => (release = r)) : Promise.resolve(json(analytics("30d")))));
    wrap(<AnalyticsPage />);
    await screen.findByText("Average order");
    fireEvent.click(screen.getByRole("button", { name: "12 months" }));
    await waitFor(() => expect(document.querySelector(".adm-insights")).toHaveAttribute("aria-busy", "true"));
    expect(screen.getByText("Average order")).toBeInTheDocument();
    release(json(analytics("12m")));
    await waitFor(() => expect(document.querySelector(".adm-insights")).not.toHaveAttribute("aria-busy"));
  });

  it("offers a table for each chart", async () => {
    fetchMock.mockImplementation(async () => json(analytics("30d")));
    wrap(<AnalyticsPage />);
    await screen.findByText("Average order");
    fireEvent.click(screen.getAllByRole("button", { name: "View as table" })[0] as HTMLElement);
    expect(await screen.findByText("$800")).toBeInTheDocument();
  });

  it("says so when there are no sales", async () => {
    fetchMock.mockImplementation(async () =>
      json(analytics("30d", { totals: totals({ orders: 0, revenueCents: 0 }), revenueSeries: [{ date: "2026-12-09", cents: 0, orders: 0 }], topProducts: [], byCategory: [] })),
    );
    wrap(<AnalyticsPage />);
    expect(await screen.findByText("No sales in this range")).toBeInTheDocument();
  });
});

const entry = (id: string, createdAt: string, over: Partial<AuditEntry> = {}): AuditEntry => ({
  id,
  actor: "admin@varno.test",
  action: "product.update",
  entityType: "product",
  entityId: "p1",
  summary: `Updated product ${id}`,
  changes: null,
  createdAt,
  ...over,
});

describe("audit log", () => {
  it("groups consecutive entries by local day, keeping order", () => {
    const a = entry("a", "2026-12-09T15:00:00");
    const b = entry("b", "2026-12-09T09:00:00");
    const c = entry("c", "2026-12-08T22:00:00");
    const groups = groupByDay([a, b, c]);
    expect(groups.map((g) => g.entries.map((e) => e.id))).toEqual([["a", "b"], ["c"]]);
    expect(groups[0]?.heading).toMatch(/December 9, 2026/);
  });

  it("links entities that have a page", () => {
    expect(entityLink({ entityType: "order", entityId: "o1" })).toBe("/admin/orders/o1");
    expect(entityLink({ entityType: "product", entityId: "featured" })).toBe("/admin/featured");
    expect(entityLink({ entityType: "user", entityId: "u1" })).toBeNull();
  });

  it("lists days and expands changes as before (struck) and after", async () => {
    const items = [
      entry("a", "2026-12-09T15:00:00", { changes: { status: ["draft", "active"] }, summary: "Updated product Alpha" }),
      entry("c", "2026-12-08T22:00:00", { entityType: "user", summary: "Made x@y.z staff" }),
    ];
    fetchMock.mockImplementation(async () => json({ items, nextCursor: null }));
    wrap(<AuditPage />);
    expect(await screen.findByRole("heading", { name: /December 9, 2026/ })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: /December 8, 2026/ })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Show changes" }));
    const before = screen.getByText("draft");
    expect(before.tagName).toBe("DEL");
    expect(screen.getByText("active")).toBeInTheDocument();
  });

  it("renders array changes such as roles as a list, never a joined string", async () => {
    const items = [entry("r", "2026-12-09T15:00:00", { entityType: "user", changes: { roles: [["customer"], ["customer", "staff"]] }, summary: "Granted staff to x.z" })];
    fetchMock.mockImplementation(async () => json({ items, nextCursor: null }));
    wrap(<AuditPage />);
    fireEvent.click(await screen.findByRole("button", { name: "Show changes" }));
    expect(within(screen.getByRole("table", { name: "Changes" })).getAllByRole("listitem")).toHaveLength(3);
    expect(screen.queryByText("customer,staff")).not.toBeInTheDocument();
    expect(screen.getByText("staff")).toBeInTheDocument();
  });

  it("strikes only the roles that were removed, never the ones that stayed", async () => {
    const items = [entry("r", "2026-12-09T15:00:00", { entityType: "user", changes: { roles: [["customer", "staff"], ["customer"]] }, summary: "Removed staff from x.z" })];
    fetchMock.mockImplementation(async () => json({ items, nextCursor: null }));
    wrap(<AuditPage />);
    fireEvent.click(await screen.findByRole("button", { name: "Show changes" }));
    const table = screen.getByRole("table", { name: "Changes" });
    const struck = Array.from(table.querySelectorAll("del")).map((d) => d.textContent);
    expect(struck).toEqual(["staff"]);
  });

  it("labels all three audit filters", async () => {
    fetchMock.mockImplementation(async () => json({ items: [], nextCursor: null }));
    wrap(<AuditPage />);
    for (const l of ["Search", "Type", "Actor email"]) expect(await screen.findByLabelText(l)).toBeInTheDocument();
  });

  it("shows the filtered empty state", async () => {
    fetchMock.mockImplementation(async () => json({ items: [], nextCursor: null }));
    wrap(<AuditPage />, "admin", "/admin/audit?q=zzz");
    expect(await screen.findByText("Nothing matches")).toBeInTheDocument();
  });
});

describe("team", () => {
  const members = [
    { id: "u1", email: "admin@varno.test", displayName: "Admin", roles: ["customer", "admin"] },
    { id: "u2", email: "staff@varno.test", displayName: "Staff", roles: ["customer", "staff"] },
  ];

  it("shows last_admin inline when the only admin is demoted", async () => {
    fetchMock.mockImplementation(async (_url: string, init?: RequestInit) =>
      init?.method === "POST" ? json({ status: 409, code: "last_admin", title: "Conflict", detail: "last_admin: this is the only admin." }, 409) : json(members),
    );
    wrap(<TeamPage />);
    await screen.findByText("admin@varno.test");
    fireEvent.change(screen.getAllByLabelText("Role")[1] as HTMLElement, { target: { value: "staff" } });
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("There must always be one admin");
  });

  it("shows not_found inline when adding an unknown email", async () => {
    fetchMock.mockImplementation(async (_url: string, init?: RequestInit) =>
      init?.method === "POST" ? json({ status: 404, code: "not_found", title: "Not found", detail: "No account has that email." }, 404) : json(members),
    );
    wrap(<TeamPage />);
    await screen.findByText("staff@varno.test");
    fireEvent.change(screen.getByLabelText("Email of an existing account"), { target: { value: "ghost@nowhere.test" } });
    fireEvent.click(screen.getByRole("button", { name: "Add team member" }));
    expect(await screen.findByText(/No account has that email/)).toBeInTheDocument();
  });

  it("confirms before removing and reports a last_admin conflict", async () => {
    fetchMock.mockImplementation(async (_url: string, init?: RequestInit) =>
      init?.method === "DELETE" ? json({ status: 409, code: "last_admin", title: "Conflict", detail: "last_admin" }, 409) : json(members),
    );
    wrap(<TeamPage />);
    await screen.findByText("admin@varno.test");
    fireEvent.click(screen.getByRole("button", { name: "Remove admin@varno.test from the team" }));
    expect(fetchMock.mock.calls.some((c) => (c[1] as RequestInit | undefined)?.method === "DELETE")).toBe(false);
    const dialog = await screen.findByRole("dialog");
    fireEvent.click(within(dialog).getByRole("button", { name: "Remove" }));
    expect(await screen.findByText(/There must always be one admin/)).toBeInTheDocument();
  });
});

describe("role gating", () => {
  it("shows staff the Admins only notice and never loads the page", () => {
    wrap(
      <AdminOnlyRoute title="Team">
        <TeamPage />
      </AdminOnlyRoute>,
      "staff",
    );
    expect(screen.getByText("Admins only")).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("renders the page for admins", async () => {
    fetchMock.mockImplementation(async () => json([]));
    wrap(
      <AdminOnlyRoute title="Team">
        <TeamPage />
      </AdminOnlyRoute>,
      "admin",
    );
    expect(await screen.findByText("No team members")).toBeInTheDocument();
  });
});
