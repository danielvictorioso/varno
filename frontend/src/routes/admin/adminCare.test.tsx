import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { useState } from "react";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "@/api/errors";
import type { AdminOrderFull } from "@/api/adminCare";
import { markSession } from "@/api/hooks";
import { AdminGate } from "@/components/admin/AdminLayout";
import { navFor } from "@/components/admin/nav";
import { RefundDialog, money2, parseDollars } from "@/components/admin/OrderCare";
import { ProductPicker } from "@/components/admin/ProductPicker";
import { moveItem } from "@/components/admin/reorder";
import { ToastProvider } from "@/components/primitives/Toast";
import { MediaSection } from "@/routes/admin/MediaSection";
import { emptyForm, type ProductForm } from "@/routes/admin/productForm";

const uploadImage = vi.hoisted(() => vi.fn());
vi.mock("@/api/adminCare", async (orig) => ({ ...(await orig<typeof import("@/api/adminCare")>()), uploadImage }));

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": status >= 400 ? "application/problem+json" : "application/json" } });
}
function problem(status: number, code: string, detail: string) {
  return json({ status, code, title: code, detail }, status);
}

function wrap(ui: React.ReactNode, path = "/admin") {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <ToastProvider>
        <MemoryRouter initialEntries={[path]}>{ui}</MemoryRouter>
      </ToastProvider>
    </QueryClientProvider>,
  );
}

let fetchMock: ReturnType<typeof vi.fn>;
beforeEach(() => {
  fetchMock = vi.fn();
  vi.stubGlobal("fetch", fetchMock);
  uploadImage.mockReset();
});
afterEach(() => {
  vi.unstubAllGlobals();
  markSession(false);
});

describe("admin guard by role", () => {
  const me = (roles: string[]) => {
    markSession(true);
    fetchMock.mockImplementation(async () => json({ id: "u", email: "a@b.c", displayName: "A", roles }));
  };

  it("lists no Team or Audit log for staff", async () => {
    me(["customer", "staff"]);
    wrap(
      <AdminGate>
        <p>content</p>
      </AdminGate>,
    );
    await screen.findByText("content");
    const nav = screen.getAllByRole("navigation", { name: "Admin" })[0] as HTMLElement;
    expect(within(nav).getByRole("link", { name: "Orders" })).toBeInTheDocument();
    expect(within(nav).getByRole("link", { name: "Returns" })).toBeInTheDocument();
    expect(within(nav).queryByRole("link", { name: "Team" })).toBeNull();
    expect(within(nav).queryByRole("link", { name: "Audit log" })).toBeNull();
  });

  it("lists Team and Audit log for admins", async () => {
    me(["customer", "admin"]);
    wrap(
      <AdminGate>
        <p>content</p>
      </AdminGate>,
    );
    await screen.findByText("content");
    const nav = screen.getAllByRole("navigation", { name: "Admin" })[0] as HTMLElement;
    expect(within(nav).getByRole("link", { name: "Team" })).toBeInTheDocument();
    expect(within(nav).getByRole("link", { name: "Audit log" })).toBeInTheDocument();
  });

  it("shows the 403 page to customers", async () => {
    me(["customer"]);
    wrap(
      <AdminGate>
        <p>content</p>
      </AdminGate>,
    );
    await screen.findByText("This area is for store staff");
    expect(screen.queryByText("content")).toBeNull();
  });

  it("navFor groups follow the spec and drop admin-only items for staff", () => {
    expect(navFor("admin").map((g) => g.label)).toEqual(["Overview", "Catalog", "Sales", "Content", "Settings"]);
    expect(navFor("staff").map((g) => g.label)).toEqual(["Overview", "Catalog", "Sales", "Content"]);
  });
});

describe("refund dialog", () => {
  const order = {
    id: "o1",
    number: "VR-1001",
    status: "delivered",
    totalCents: 12000,
    refundedCents: 0,
    returns: [],
  } as unknown as AdminOrderFull;

  const route = (refund: () => Response) => {
    fetchMock.mockImplementation(async (url: string) => {
      if (url.includes("/payments/config")) return json({ provider: "fake", publishableKey: null });
      if (url.includes("/admin/returns")) return json({ items: [], nextCursor: null });
      if (url.includes("/refunds")) return refund();
      return json({});
    });
  };
  const open = () => wrap(<RefundDialog order={order} open onClose={() => undefined} />);
  const refundCalls = () => fetchMock.mock.calls.filter((c) => String(c[0]).includes("/refunds"));

  it("prefills the refundable remainder, shows the provider and mirrors the amount in the confirm label", async () => {
    route(() => json({}, 201));
    open();
    expect(await screen.findByLabelText("Amount (USD)")).toHaveValue("120.00");
    expect(screen.getByRole("button", { name: "Refund $120.00" })).toBeInTheDocument();
    await screen.findByText("Fake");
    fireEvent.change(screen.getByLabelText("Amount (USD)"), { target: { value: "45.5" } });
    expect(screen.getByRole("button", { name: "Refund $45.50" })).toBeInTheDocument();
  });

  it("blocks an amount above the remainder and a missing reason before calling the API", async () => {
    route(() => json({}, 201));
    open();
    fireEvent.change(await screen.findByLabelText("Amount (USD)"), { target: { value: "500" } });
    fireEvent.click(screen.getByRole("button", { name: "Refund" }));
    expect(await screen.findByText(/more than the \$120\.00 left/)).toBeInTheDocument();
    expect(screen.getByText("Give a reason for the refund.")).toBeInTheDocument();
    expect(refundCalls()).toHaveLength(0);
  });

  it("shows refund_exceeds inline on the amount and uses a fresh Idempotency-Key for the next attempt", async () => {
    route(() => problem(409, "refund_exceeds", "Only $20.00 is left to refund."));
    open();
    fireEvent.change(await screen.findByLabelText("Reason"), { target: { value: "Damaged in transit" } });
    fireEvent.click(screen.getByRole("button", { name: "Refund $120.00" }));
    expect(await screen.findByText("Only $20.00 is left to refund.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Refund $120.00" }));
    await waitFor(() => expect(refundCalls()).toHaveLength(2));
    const keys = refundCalls().map((c) => (c[1] as RequestInit & { headers: Record<string, string> }).headers["Idempotency-Key"]);
    expect(keys[0]).toMatch(/^[0-9a-f-]{36}$/);
    expect(keys[1]).not.toBe(keys[0]);
  });

  it("shows refund_failed inline in the dialog", async () => {
    route(() => problem(502, "refund_failed", "Gateway said no."));
    open();
    fireEvent.change(await screen.findByLabelText("Reason"), { target: { value: "Changed mind" } });
    fireEvent.click(screen.getByRole("button", { name: "Refund $120.00" }));
    expect(await screen.findByText(/payment provider refused this refund/)).toBeInTheDocument();
  });

  it("parses and formats money", () => {
    expect(parseDollars("120")).toBe(12000);
    expect(parseDollars("$1.5")).toBe(150);
    expect(parseDollars("0")).toBeNull();
    expect(parseDollars("1.234")).toBeNull();
    expect(money2(12000)).toBe("$120.00");
  });
});

describe("image upload", () => {
  function Host() {
    const [form, setForm] = useState<ProductForm>(emptyForm("c"));
    return (
      <>
        <MediaSection form={form} setForm={setForm} errors={{}} clear={() => undefined} />
        <output data-testid="count">{form.images.length}</output>
      </>
    );
  }
  const pick = (file: File) => fireEvent.change(screen.getByLabelText("Choose image files"), { target: { files: [file] } });

  it("shows the 413 and 415 messages inline with the file name", async () => {
    uploadImage.mockRejectedValueOnce(new ApiError({ status: 413, code: "payload_too_large", title: "Too large" }));
    uploadImage.mockRejectedValueOnce(new ApiError({ status: 415, code: "unsupported_media", title: "Unsupported" }));
    wrap(<Host />);
    pick(new File(["x"], "big.png", { type: "image/png" }));
    expect(await screen.findByText(/too large\. Use a file under 8 MB/)).toBeInTheDocument();
    pick(new File(["x"], "doc.pdf", { type: "application/pdf" }));
    expect(await screen.findByText(/not a JPEG, PNG or WebP/)).toBeInTheDocument();
    expect(screen.getByText("doc.pdf")).toBeInTheDocument();
    expect(screen.getByTestId("count")).toHaveTextContent("0");
  });

  it("keeps one error at a time, replaced by the newest and cleared by a success", async () => {
    uploadImage.mockRejectedValueOnce(new ApiError({ status: 413, code: "payload_too_large", title: "Too large" }));
    uploadImage.mockRejectedValueOnce(new ApiError({ status: 413, code: "payload_too_large", title: "Too large" }));
    uploadImage.mockResolvedValueOnce({ url: "/media/ok.webp", width: 1, height: 1 });
    wrap(<Host />);
    pick(new File(["x"], "a.png", { type: "image/png" }));
    await screen.findByText("a.png");
    pick(new File(["x"], "b.png", { type: "image/png" }));
    await waitFor(() => expect(screen.queryByText("a.png")).not.toBeInTheDocument());
    expect(screen.getAllByRole("alert")).toHaveLength(1);
    pick(new File(["x"], "c.webp", { type: "image/webp" }));
    await waitFor(() => expect(screen.getByTestId("count")).toHaveTextContent("1"));
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("adds a thumbnail row with required alt text on success", async () => {
    uploadImage.mockResolvedValueOnce({ url: "/media/abc.webp", width: 800, height: 1000 });
    wrap(<Host />);
    pick(new File(["x"], "ok.webp", { type: "image/webp" }));
    expect(await screen.findByLabelText(/Alt text/)).toBeRequired();
    expect(screen.getByLabelText("Image URL")).toHaveValue("/media/abc.webp");
    expect(screen.getByText("Required. Describe the image for screen readers.")).toBeInTheDocument();
  });

  it("can retry a failed upload", async () => {
    uploadImage.mockRejectedValueOnce(new ApiError({ status: 0, code: "network_error", title: "Offline" }));
    uploadImage.mockResolvedValueOnce({ url: "/media/z.webp", width: 1, height: 1 });
    wrap(<Host />);
    pick(new File(["x"], "r.png", { type: "image/png" }));
    fireEvent.click(await screen.findByRole("button", { name: "Retry" }));
    await waitFor(() => expect(screen.getByTestId("count")).toHaveTextContent("1"));
  });
});

describe("featured reorder", () => {
  const products = ["Alpha", "Bravo", "Charlie"].map((name, i) => ({
    id: `p${i}`,
    slug: name.toLowerCase(),
    name,
    tagline: "",
    kind: "watch",
    image: null,
    status: "active",
  }));

  function Host({ onChange }: { onChange: (ids: string[]) => void }) {
    const [ids, setIds] = useState(["p0", "p1", "p2"]);
    return (
      <ProductPicker
        value={ids}
        max={3}
        listLabel="Featured order"
        emptyText="none"
        onChange={(next) => {
          setIds(next);
          onChange(next);
        }}
      />
    );
  }

  it("moves with the keyboard buttons and removes", async () => {
    fetchMock.mockImplementation(async () => json({ items: products, nextCursor: null }));
    const onChange = vi.fn();
    wrap(<Host onChange={onChange} />);
    const list = await screen.findByRole("list", { name: /Featured order/ });
    await within(list).findByText("Bravo");
    fireEvent.click(within(list).getByRole("button", { name: "Move Bravo up" }));
    expect(onChange).toHaveBeenLastCalledWith(["p1", "p0", "p2"]);
    expect(within(list).getByRole("button", { name: "Move Bravo up" })).toBeDisabled();
    fireEvent.click(within(list).getByRole("button", { name: "Move Alpha down" }));
    expect(onChange).toHaveBeenLastCalledWith(["p1", "p2", "p0"]);
    fireEvent.click(within(list).getByRole("button", { name: "Remove Charlie" }));
    expect(onChange).toHaveBeenLastCalledWith(["p1", "p0"]);
  });

  it("stops adding at the limit", async () => {
    fetchMock.mockImplementation(async () => json({ items: [...products, { ...products[0], id: "p9", name: "Delta", slug: "delta" }], nextCursor: null }));
    wrap(<Host onChange={() => undefined} />);
    expect(await screen.findByRole("button", { name: "Add Delta" })).toBeDisabled();
    expect(screen.getByText(/list is full at 3 products/)).toBeInTheDocument();
  });

  it("moveItem returns a new array and ignores out-of-range moves", () => {
    const a = ["a", "b", "c"];
    expect(moveItem(a, 0, 2)).toEqual(["b", "c", "a"]);
    expect(moveItem(a, 2, 0)).toEqual(["c", "a", "b"]);
    expect(moveItem(a, 0, 5)).toEqual(a);
    expect(a).toEqual(["a", "b", "c"]);
  });
});
