import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Address, Profile, Role } from "@/api/types";
import { ToastProvider } from "@/components/primitives/Toast";
import { AccountMenu } from "@/features/account/AccountMenu";
import { DeleteDialog, isDeleteReady } from "@/features/account/DeleteDialog";
import { AccountRoutes } from "@/routes/account/AccountRoutes";

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
const problem = (status: number, code: string, title: string) => new Response(JSON.stringify({ status, code, title }), { status, headers: { "content-type": "application/problem+json" } });

const user = (over: Partial<{ displayName: string; roles: Role[] }> = {}) => ({ id: "u1", email: "marisol@varno.test", displayName: "Marisol Quintana", roles: ["customer"] as Role[], ...over });
const profile = (over: Partial<Profile> = {}): Profile => ({ ...user(), createdAt: "2026-01-01T00:00:00Z", preferences: { newsletter: false, newArrivals: true, reviewReminders: true }, pendingEmail: null, ...over });
const address = (id: string, over: Partial<Address> = {}): Address => ({ id, label: null, isDefaultShipping: false, fullName: `Person ${id}`, line1: "1 Main St", city: "Austin", region: "TX", postalCode: "78701", country: "US", ...over });

type Handler = (init: RequestInit | undefined, url: string) => Response | Promise<Response>;
function stubApi(routes: Record<string, Handler>) {
  const calls: { method: string; path: string; body: unknown }[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn((url: string, init?: RequestInit) => {
      const method = init?.method ?? "GET";
      const path = url.replace("/api/v1", "").split("?")[0] as string;
      calls.push({ method, path, body: init?.body ? JSON.parse(String(init.body)) : undefined });
      const h = routes[`${method} ${path}`];
      return Promise.resolve(h ? h(init, url) : json({ items: [], nextCursor: null }));
    }),
  );
  return calls;
}

function renderAt(path: string, ui?: React.ReactNode) {
  return render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter initialEntries={[path]}>
        <ToastProvider>{ui ?? <Routes><Route path="/account/*" element={<AccountRoutes />} /></Routes>}</ToastProvider>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

beforeEach(() => localStorage.setItem("varno.session", "1"));
afterEach(() => {
  vi.unstubAllGlobals();
  localStorage.clear();
});

describe("account greeting", () => {
  it("greets by first name in normal case even when the name was typed in capitals", async () => {
    stubApi({ "GET /auth/me": () => json(user({ displayName: "MARISOL QUINTANA" })), "GET /account/addresses": () => json([]) });
    renderAt("/account");
    const h1 = await screen.findByRole("heading", { level: 1 });
    expect(h1).toHaveTextContent("Hello, Marisol");
    expect(h1.textContent).not.toMatch(/MARISOL/);
    expect(screen.getByText("Marisol Quintana")).toBeInTheDocument();
  });
});

describe("store admin visibility", () => {
  const menu = (roles: Role[]) => {
    renderAt("/", <AccountMenu user={user({ roles })} />);
    fireEvent.click(screen.getByRole("button", { name: "Account menu" }));
  };
  it("hides Store admin from customers", () => {
    menu(["customer"]);
    expect(screen.getByRole("menuitem", { name: "Account" })).toBeInTheDocument();
    expect(screen.getByRole("menuitem", { name: "Orders" })).toBeInTheDocument();
    expect(screen.getByRole("menuitem", { name: "Wishlist" })).toBeInTheDocument();
    expect(screen.queryByRole("menuitem", { name: "Store admin" })).not.toBeInTheDocument();
  });
  it.each<Role>(["staff", "admin"])("shows Store admin linking to /admin for %s", (role) => {
    menu(["customer", role]);
    expect(screen.getByRole("menuitem", { name: "Store admin" })).toHaveAttribute("href", "/admin");
    expect(screen.getByRole("menuitem", { name: "Sign out" })).toBeInTheDocument();
  });
  it("shows the quiet Store admin row on the overview for staff only", async () => {
    stubApi({ "GET /auth/me": () => json(user({ roles: ["customer", "staff"] })), "GET /account/addresses": () => json([]) });
    renderAt("/account");
    expect(await screen.findByText("Store admin")).toBeInTheDocument();
  });
});

describe("security", () => {
  it("shows a wrong current password under the password field", async () => {
    const calls = stubApi({
      "GET /auth/me": () => json(user()),
      "GET /account": () => json(profile()),
      "POST /account/password": () => problem(403, "reauth_failed", "Reauthentication failed"),
    });
    renderAt("/account/security");
    const changes = await screen.findAllByRole("button", { name: "Change" });
    fireEvent.click(changes[1] as HTMLElement);
    const form = await screen.findByRole("button", { name: "Change password" });
    const scope = within(form.closest("form") as HTMLElement);
    fireEvent.change(scope.getByLabelText("Current password"), { target: { value: "wrong-password-1" } });
    fireEvent.change(scope.getByLabelText("New password"), { target: { value: "a-brand-new-pass-9" } });
    fireEvent.click(form);
    const msg = await screen.findByText("That password isn't correct.");
    expect(scope.getByLabelText("Current password")).toHaveAttribute("aria-invalid", "true");
    expect(msg.closest(".field")).toContainElement(scope.getByLabelText("Current password"));
    expect(calls.find((c) => c.path === "/account/password")?.body).toEqual({ currentPassword: "wrong-password-1", newPassword: "a-brand-new-pass-9" });
  });
});

describe("addresses", () => {
  it("moves the Default tag to the address you make default, sending the full address", async () => {
    let list = [address("a1", { isDefaultShipping: true }), address("a2", { line2: "Apt 4", phone: "555" })];
    const calls = stubApi({
      "GET /auth/me": () => json(user()),
      "GET /account/addresses": () => json(list),
      "PUT /account/addresses/a2": (init) => {
        const body = JSON.parse(String(init?.body)) as { isDefaultShipping: boolean };
        list = [address("a2", { isDefaultShipping: body.isDefaultShipping, line2: "Apt 4", phone: "555" }), address("a1")];
        return json(list[0]);
      },
    });
    renderAt("/account/addresses");
    const second = (await screen.findByText("Person a2")).closest("li") as HTMLElement;
    expect(within(second).queryByText("Default")).not.toBeInTheDocument();
    fireEvent.click(within(second).getByRole("button", { name: /Make Person a2, 1 Main St the default address/ }));
    await waitFor(() => expect(document.querySelector(".addrs li")).toHaveTextContent("Person a2"));
    const first = (screen.getByText("Person a2")).closest("li") as HTMLElement;
    expect(within(first).getByText("Default")).toBeInTheDocument();
    expect(screen.getAllByText("Default")).toHaveLength(1);
    const put = calls.find((c) => c.method === "PUT");
    expect(put?.body).toMatchObject({ fullName: "Person a2", line1: "1 Main St", line2: "Apt 4", phone: "555", isDefaultShipping: true });
  });

  it("explains the limit instead of offering Add address at 10", async () => {
    stubApi({ "GET /auth/me": () => json(user()), "GET /account/addresses": () => json(Array.from({ length: 10 }, (_, i) => address(`x${i}`, { isDefaultShipping: i === 0 }))) });
    renderAt("/account/addresses");
    expect(await screen.findByText(/Remove one to add another/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Add address" })).not.toBeInTheDocument();
  });
});

describe("delete account dialog", () => {
  it("keeps Delete account disabled until the password and the word DELETE are both entered", () => {
    expect(isDeleteReady("", "DELETE")).toBe(false);
    expect(isDeleteReady("pw", "delete")).toBe(false);
    expect(isDeleteReady("pw", "DELETE")).toBe(true);
    const onConfirm = vi.fn();
    renderAt("/", <DeleteDialog open onClose={() => undefined} onConfirm={onConfirm} pending={false} />);
    const confirm = screen.getByRole("button", { name: "Delete account" });
    expect(confirm).toBeDisabled();
    fireEvent.change(screen.getByLabelText("Current password"), { target: { value: "secret-pass-1" } });
    expect(confirm).toBeDisabled();
    fireEvent.change(screen.getByLabelText("Type DELETE to confirm"), { target: { value: "delete" } });
    expect(confirm).toBeDisabled();
    fireEvent.change(screen.getByLabelText("Type DELETE to confirm"), { target: { value: "DELETE" } });
    expect(confirm).toBeEnabled();
    fireEvent.click(confirm);
    expect(onConfirm).toHaveBeenCalledWith("secret-pass-1");
  });
});
