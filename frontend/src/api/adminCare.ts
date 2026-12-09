import { keepPreviousData, useInfiniteQuery, useMutation, useQueries, useQuery, useQueryClient, type InfiniteData } from "@tanstack/react-query";
import { adminKeys, type AdminProduct, type AdminProductRow } from "@/api/admin";
import { api, API_BASE } from "@/api/client";
import { ApiError, networkError, parseProblem } from "@/api/errors";
import type { Address, Image, Money, Order, OrderItem, OrderSummary, Page, ProductCard } from "@/api/types";

/* ---------- DTOs (section 6.4.5, admin) ---------- */

export type Carrier = "ups" | "fedex" | "usps" | "dhl";
export const CARRIERS: { value: Carrier; label: string }[] = [
  { value: "ups", label: "UPS" },
  { value: "fedex", label: "FedEx" },
  { value: "usps", label: "USPS" },
  { value: "dhl", label: "DHL" },
];
export type ShipmentEventStatus = "label_created" | "in_transit" | "out_for_delivery" | "delivered" | "exception";
export const SHIPMENT_EVENT_LABEL: Record<ShipmentEventStatus, string> = {
  label_created: "Label created",
  in_transit: "In transit",
  out_for_delivery: "Out for delivery",
  delivered: "Delivered",
  exception: "Exception",
};
export type ShipmentEvent = { status: ShipmentEventStatus; location: string | null; note: string | null; occurredAt: string };
export type Shipment = { carrier: Carrier; trackingNumber: string; trackingUrl: string; estimatedDelivery: string | null; events: ShipmentEvent[] };

export type ReturnStatus = "requested" | "approved" | "rejected" | "received" | "refunded" | "cancelled";
export type ReturnReason = "changed_mind" | "wrong_size" | "not_as_described" | "damaged" | "other";
export const RETURN_STATUSES: ReturnStatus[] = ["requested", "approved", "rejected", "received", "refunded", "cancelled"];
export const RETURN_REASON_LABEL: Record<ReturnReason, string> = {
  changed_mind: "Changed my mind",
  wrong_size: "Wrong size",
  not_as_described: "Not as described",
  damaged: "Damaged",
  other: "Other",
};
export type ReturnItem = { orderItemId: string; productName: string; variantName: string; image: Image | null; quantity: number; unitPriceCents: Money };
export type ReturnRequest = {
  id: string;
  number: string;
  orderNumber: string;
  status: ReturnStatus;
  reason: ReturnReason;
  note: string | null;
  resolutionNote: string | null;
  items: ReturnItem[];
  refundCents: Money;
  createdAt: string;
  updatedAt: string;
};
export type AdminReturn = ReturnRequest & { email: string };

export type Refund = {
  id: string;
  amountCents: Money;
  reason: string;
  provider: "stripe" | "fake";
  status: "succeeded" | "pending" | "failed";
  createdAt: string;
  returnNumber: string | null;
};

/** The admin order: the storefront order plus shipment, refunds and linked returns. */
export type AdminOrderFull = Omit<Order, "items"> & {
  items: (OrderItem & { id: string })[];
  refundedCents: Money;
  shipment: Shipment | null;
  returns: { number: string; status: ReturnStatus }[];
  refunds?: Refund[];
};

export type AdminCollection = {
  id: string;
  slug: string;
  title: string;
  dek: string;
  /** Paragraphs separated by blank lines. */
  story: string;
  heroProductId: string | null;
  status: "draft" | "published";
  sortOrder: number;
  productIds: string[];
  createdAt: string;
  updatedAt: string;
};
export type CollectionInput = Omit<AdminCollection, "id" | "createdAt" | "updatedAt">;

export type AdminCustomerRow = { id: string; email: string; displayName: string; createdAt: string; ordersCount: number; totalSpentCents: number; lastOrderAt: string | null; deleted: boolean };
export type AdminCustomerDetail = { customer: AdminCustomerRow; addresses: Address[]; orders: OrderSummary[]; returns: ReturnRequest[] };

export const MAX_FEATURED = 12;

/* ---------- Keys ---------- */

export const careKeys = {
  collections: ["admin", "collections"] as const,
  collection: (id: string) => ["admin", "collection", id] as const,
  productIndex: ["admin", "product-index"] as const,
  featured: ["admin", "featured"] as const,
  customers: (q: string) => ["admin", "customers", { q }] as const,
  customer: (id: string) => ["admin", "customer", id] as const,
  returns: (status: string) => ["admin", "returns", { status }] as const,
  returnsAll: ["admin", "returns"] as const,
};

const retryNot4xx = (count: number, err: unknown) => !(err instanceof ApiError && err.status >= 400 && err.status < 500) && count < 2;

/* ---------- Uploads ---------- */

export type UploadResult = { url: string; width: number; height: number };

/** Multipart upload with progress. Uses XHR because `fetch` cannot report upload progress. Errors map to `ApiError` (413, 415 and the network). */
export function uploadImage(file: File, onProgress?: (fraction: number) => void, signal?: AbortSignal): Promise<UploadResult> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", `${API_BASE}/admin/uploads`);
    xhr.withCredentials = true;
    xhr.setRequestHeader("X-Requested-With", "store");
    xhr.setRequestHeader("Accept", "application/json");
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable && e.total > 0) onProgress?.(e.loaded / e.total);
    };
    xhr.onerror = () => reject(networkError());
    xhr.onabort = () => reject(new DOMException("Aborted", "AbortError"));
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        try {
          resolve(JSON.parse(xhr.responseText) as UploadResult);
        } catch {
          reject(new ApiError({ status: xhr.status, code: "unknown_error", title: "Upload failed" }));
        }
        return;
      }
      void parseProblem(
        new Response(xhr.responseText, { status: xhr.status, headers: { "content-type": xhr.getResponseHeader("content-type") ?? "" } }),
      ).then(reject);
    };
    signal?.addEventListener("abort", () => xhr.abort());
    const form = new FormData();
    form.append("file", file);
    xhr.send(form);
  });
}

/** Inline wording for an upload failure. */
export function uploadErrorMessage(e: unknown): string {
  if (e instanceof ApiError) {
    if (e.status === 413) return "That image is too large. Use a file under 8 MB and no wider than 6000 px.";
    if (e.status === 415) return "That file is not a JPEG, PNG or WebP image.";
    if (e.status === 0) return "Can't reach the store. Check your connection and try again.";
    return e.detail ?? e.title;
  }
  return "The upload failed. Try again.";
}

/* ---------- Collections ---------- */

export function useAdminCollections() {
  return useQuery({ queryKey: careKeys.collections, queryFn: () => api<AdminCollection[]>("/admin/collections"), retry: retryNot4xx });
}

export function useAdminCollection(id: string | undefined) {
  return useQuery({
    queryKey: careKeys.collection(id ?? ""),
    enabled: !!id,
    queryFn: () => api<AdminCollection>(`/admin/collections/${encodeURIComponent(id ?? "")}`),
    retry: retryNot4xx,
    staleTime: 0,
  });
}

export function useSaveCollection(id: string | null) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: CollectionInput) =>
      id ? api<AdminCollection>(`/admin/collections/${encodeURIComponent(id)}`, { method: "PUT", body: input }) : api<AdminCollection>("/admin/collections", { method: "POST", body: input }),
    onSuccess: (c) => {
      qc.setQueryData(careKeys.collection(c.id), c);
      void qc.invalidateQueries({ queryKey: careKeys.collections });
    },
  });
}

export function useDeleteCollection() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api<undefined>(`/admin/collections/${encodeURIComponent(id)}`, { method: "DELETE" }),
    onSuccess: () => void qc.invalidateQueries({ queryKey: careKeys.collections }),
  });
}

/* ---------- Product index (names for pickers) ---------- */

/** Every product, paged 48 at a time, as one list. Small catalog, so pickers can resolve ids to names locally. */
export function useProductIndex() {
  return useQuery({
    queryKey: careKeys.productIndex,
    queryFn: async (): Promise<AdminProductRow[]> => {
      const out: AdminProductRow[] = [];
      let cursor = "";
      for (let i = 0; i < 20; i++) {
        const page = await api<Page<AdminProductRow>>("/admin/products", { query: { cursor: cursor || undefined, limit: 48 } });
        out.push(...page.items);
        if (!page.nextCursor) break;
        cursor = page.nextCursor;
      }
      return out;
    },
    retry: retryNot4xx,
    staleTime: 30_000,
  });
}

/* ---------- Featured ---------- */

/**
 * The API has no read endpoint for the featured order, so this reads the storefront listing in featured order
 * and keeps the products whose admin record carries a `featuredRank`.
 */
export function useFeatured() {
  const lead = useQuery({
    queryKey: [...careKeys.featured, "lead"],
    queryFn: () => api<Page<ProductCard>>("/products", { query: { sort: "featured", limit: 24 } }),
    retry: retryNot4xx,
    staleTime: 0,
  });
  const ids = (lead.data?.items ?? []).slice(0, MAX_FEATURED + 4).map((p) => p.id);
  const details = useQueries({
    queries: ids.map((id) => ({
      queryKey: adminKeys.product(id),
      queryFn: async () => (await api<AdminProduct>(`/admin/products/${encodeURIComponent(id)}`)) as AdminProduct,
      staleTime: 0,
    })),
  });
  const settled = lead.isSuccess && details.every((d) => !d.isPending);
  const failed = lead.error ?? details.find((d) => d.error)?.error ?? null;
  const featured = settled
    ? details
        .map((d) => d.data)
        .filter((p): p is AdminProduct => !!p && p.featuredRank !== null)
        .sort((a, b) => (a.featuredRank ?? 0) - (b.featuredRank ?? 0))
        .map((p) => p.id)
    : null;
  return { ids: featured, isPending: lead.isPending || (!settled && !failed), error: failed, refetch: () => void lead.refetch() };
}

export function useSaveFeatured() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (productIds: string[]) => api<{ productIds: string[] }>("/admin/merchandising/featured", { method: "PUT", body: { productIds } }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: careKeys.featured });
      void qc.invalidateQueries({ queryKey: ["admin", "product"] });
      void qc.invalidateQueries({ queryKey: adminKeys.productsAll });
    },
  });
}

/* ---------- Customers ---------- */

export function useAdminCustomers(q: string) {
  return useInfiniteQuery({
    queryKey: careKeys.customers(q),
    queryFn: ({ pageParam }) => api<Page<AdminCustomerRow>>("/admin/customers", { query: { q: q || undefined, cursor: pageParam || undefined, limit: 24 } }),
    initialPageParam: "",
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    placeholderData: keepPreviousData,
    retry: retryNot4xx,
  });
}

export function useAdminCustomer(id: string | null | undefined) {
  return useQuery({
    queryKey: careKeys.customer(id ?? ""),
    enabled: !!id,
    queryFn: () => api<AdminCustomerDetail>(`/admin/customers/${encodeURIComponent(id ?? "")}`),
    retry: retryNot4xx,
  });
}

/* ---------- Returns ---------- */

export function useAdminReturns(status: string) {
  return useInfiniteQuery({
    queryKey: careKeys.returns(status),
    queryFn: ({ pageParam }) => api<Page<AdminReturn>>("/admin/returns", { query: { status: status || undefined, cursor: pageParam || undefined, limit: 24 } }),
    initialPageParam: "",
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    placeholderData: keepPreviousData,
    retry: retryNot4xx,
  });
}

export function useReturnStatus() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (v: { id: string; status: "approved" | "rejected" | "received"; resolutionNote?: string }) =>
      api<AdminReturn>(`/admin/returns/${encodeURIComponent(v.id)}/status`, { method: "POST", body: { status: v.status, resolutionNote: v.resolutionNote || undefined } }),
    onSettled: () => {
      void qc.invalidateQueries({ queryKey: careKeys.returnsAll });
      void qc.invalidateQueries({ queryKey: ["admin", "return-one"] });
      void qc.invalidateQueries({ queryKey: adminKeys.ordersAll });
      void qc.invalidateQueries({ queryKey: ["admin", "order"] });
    },
  });
}

/** One return by id. The admin API only lists returns, so this reads the cached lists first and pages through until it finds it. */
export function useAdminReturn(id: string | undefined) {
  const qc = useQueryClient();
  return useQuery({
    queryKey: ["admin", "return-one", id ?? ""],
    enabled: !!id,
    placeholderData: () => {
      for (const [, data] of qc.getQueriesData<InfiniteData<Page<AdminReturn>>>({ queryKey: careKeys.returnsAll })) {
        const hit = data?.pages.flatMap((p) => p.items).find((r) => r.id === id);
        if (hit) return hit;
      }
      return undefined;
    },
    queryFn: async (): Promise<AdminReturn> => {
      let cursor = "";
      for (let i = 0; i < 20; i++) {
        const page = await api<Page<AdminReturn>>("/admin/returns", { query: { cursor: cursor || undefined, limit: 48 } });
        const hit = page.items.find((r) => r.id === id);
        if (hit) return hit;
        if (!page.nextCursor) break;
        cursor = page.nextCursor;
      }
      throw new ApiError({ status: 404, code: "not_found", title: "Return not found", detail: "There is no return with that id." });
    },
    retry: retryNot4xx,
    staleTime: 0,
  });
}

/* ---------- Shipments and refunds ---------- */

function useOrderWrite<V>(id: string, run: (v: V) => Promise<AdminOrderFull>) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: run,
    onSuccess: (order) => {
      qc.setQueryData<AdminOrderFull>(adminKeys.order(id), (prev) => ({ ...order, refunds: order.refunds ?? prev?.refunds }));
      void qc.invalidateQueries({ queryKey: adminKeys.ordersAll });
      void qc.invalidateQueries({ queryKey: adminKeys.summary });
    },
  });
}

export type ShipInput = { carrier: Carrier; trackingNumber: string; estimatedDelivery?: string };
export function useShipOrder(id: string) {
  return useOrderWrite<ShipInput>(id, (v) => api<AdminOrderFull>(`/admin/orders/${encodeURIComponent(id)}/shipment`, { method: "POST", body: v }));
}

export type TrackingEventInput = { status: ShipmentEventStatus; location?: string; note?: string; occurredAt?: string };
export function useAddTrackingEvent(id: string) {
  return useOrderWrite<TrackingEventInput>(id, (v) => api<AdminOrderFull>(`/admin/orders/${encodeURIComponent(id)}/shipment/events`, { method: "POST", body: v }));
}

export type RefundInput = { amountCents: number; reason: string; returnId?: string; idempotencyKey: string };
export function useIssueRefund(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (v: RefundInput) =>
      api<Refund>(`/admin/orders/${encodeURIComponent(id)}/refunds`, {
        method: "POST",
        headers: { "Idempotency-Key": v.idempotencyKey },
        body: { amountCents: v.amountCents, reason: v.reason, returnId: v.returnId },
      }),
    onSettled: () => {
      void qc.invalidateQueries({ queryKey: adminKeys.order(id) });
      void qc.invalidateQueries({ queryKey: adminKeys.ordersAll });
      void qc.invalidateQueries({ queryKey: careKeys.returnsAll });
      void qc.invalidateQueries({ queryKey: adminKeys.summary });
    },
  });
}

