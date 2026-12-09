import { keepPreviousData, useInfiniteQuery, useMutation, useQuery, useQueryClient, type InfiniteData, type QueryClient } from "@tanstack/react-query";
import { api, API_BASE } from "@/api/client";
import { ApiError, networkError, parseProblem } from "@/api/errors";
import type {
  Category,
  Image,
  Money,
  ModelParams,
  Order,
  OrderEvent,
  OrderStatus,
  OrderSummary,
  Page,
  ProductCard,
  Variant,
  VariantOptions,
} from "@/api/types";

/* ---------- DTOs (section 6.3 Admin) ---------- */

export type ProductStatus = "draft" | "active" | "archived";
export type ReviewStatus = "published" | "hidden";

export type AdminSummary = {
  revenue30dCents: Money;
  orders30d: number;
  ordersByStatus: Record<OrderStatus, number>;
  lowStock: { variantId: string; sku: string; productName: string; variantName: string; available: number }[];
  revenueByDay: { date: string; cents: Money }[];
};

export type AdminProductRow = ProductCard & { status: ProductStatus; variantCount: number; stockTotal: number };
export type AdminVariant = Variant & { stockOnHand: number; stockReserved: number; position: number };
export type AdminImage = Image & { variantSku: string | null };
export type AdminProduct = Omit<AdminProductRow, "variantCount" | "stockTotal"> & {
  description: string;
  specs: Record<string, string | number>;
  model: ModelParams;
  variants: AdminVariant[];
  images: AdminImage[];
  featuredRank: number | null;
};

export type ProductInput = {
  slug: string;
  name: string;
  tagline: string;
  description: string;
  categoryId: string;
  kind: string;
  specs: Record<string, string | number>;
  model: ModelParams;
  status: ProductStatus;
  featuredRank: number | null;
  images: { url: string; alt: string; variantSku: string | null }[];
  variants: {
    sku: string;
    name: string;
    options: VariantOptions;
    priceCents: Money;
    compareAtCents: Money | null;
    stockOnHand: number;
    position: number;
    isActive: boolean;
  }[];
};

export type AdminOrderRow = OrderSummary & { email: string };
export type Review = {
  id: string;
  rating: 1 | 2 | 3 | 4 | 5;
  title: string;
  body: string;
  authorName: string;
  createdAt: string;
  status?: ReviewStatus;
};
export type AdminReview = Review & { productSlug: string; productName: string; status: ReviewStatus };

/** Product plus the version tag the server needs back in `If-Match`. */
export type VersionedProduct = { product: AdminProduct; etag: string | null };

/* ---------- Order flow ---------- */

export const ORDER_TRANSITIONS: Record<OrderStatus, OrderStatus[]> = {
  pending_payment: [],
  paid: ["fulfilled", "cancelled"],
  fulfilled: ["shipped", "cancelled"],
  shipped: ["delivered"],
  delivered: [],
  cancelled: [],
  expired: [],
};

export function allowedTransitions(status: OrderStatus): OrderStatus[] {
  return ORDER_TRANSITIONS[status] ?? [];
}

export const ORDER_STATUSES: OrderStatus[] = ["pending_payment", "paid", "fulfilled", "shipped", "delivered", "cancelled", "expired"];

/* ---------- Transport with ETag ---------- */

type EtagResult<T> = { data: T; etag: string | null };

/** Like `api`, but sends extra headers and also returns the response `ETag` (the shared client only returns the body). */
export async function apiWithEtag<T>(
  path: string,
  opts: { method?: "GET" | "PUT" | "POST"; body?: unknown; ifMatch?: string | null; signal?: AbortSignal } = {},
): Promise<EtagResult<T>> {
  const method = opts.method ?? "GET";
  const headers: Record<string, string> = { Accept: "application/json" };
  if (method !== "GET") headers["X-Requested-With"] = "store";
  if (opts.ifMatch) headers["If-Match"] = opts.ifMatch;
  let body: string | undefined;
  if (opts.body !== undefined) {
    headers["Content-Type"] = "application/json";
    body = JSON.stringify(opts.body);
  }
  let res: Response;
  try {
    res = await fetch(`${API_BASE}${path}`, { method, headers, body, credentials: "include", signal: opts.signal });
  } catch (e) {
    if (e instanceof DOMException && e.name === "AbortError") throw e;
    throw networkError();
  }
  if (!res.ok) throw await parseProblem(res);
  return { data: (await res.json()) as T, etag: res.headers.get("ETag") };
}

export function isConcurrentEdit(e: unknown): boolean {
  return e instanceof ApiError && e.status === 409 && e.code === "concurrent_edit";
}

/* ---------- Query keys ---------- */

export const adminKeys = {
  summary: ["admin", "summary"] as const,
  products: (q: string, status: string) => ["admin", "products", { q, status }] as const,
  productsAll: ["admin", "products"] as const,
  product: (id: string) => ["admin", "product", id] as const,
  orders: (q: string, status: string) => ["admin", "orders", { q, status }] as const,
  ordersAll: ["admin", "orders"] as const,
  order: (id: string) => ["admin", "order", id] as const,
  reviews: (status: string) => ["admin", "reviews", { status }] as const,
  reviewsAll: ["admin", "reviews"] as const,
};

const retryNot4xx = (count: number, err: unknown) => !(err instanceof ApiError && err.status >= 400 && err.status < 500) && count < 2;

/* ---------- Queries ---------- */

export function useAdminSummary() {
  return useQuery({ queryKey: adminKeys.summary, queryFn: () => api<AdminSummary>("/admin/summary"), retry: retryNot4xx });
}

export function useAdminProducts(q: string, status: string) {
  return useInfiniteQuery({
    queryKey: adminKeys.products(q, status),
    queryFn: ({ pageParam }) =>
      api<Page<AdminProductRow>>("/admin/products", { query: { q: q || undefined, status: status || undefined, cursor: pageParam || undefined, limit: 24 } }),
    initialPageParam: "",
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    placeholderData: keepPreviousData,
    retry: retryNot4xx,
  });
}

export function useAdminProduct(id: string | undefined) {
  return useQuery({
    queryKey: adminKeys.product(id ?? ""),
    enabled: !!id,
    queryFn: async (): Promise<VersionedProduct> => {
      const r = await apiWithEtag<AdminProduct>(`/admin/products/${encodeURIComponent(id ?? "")}`);
      return { product: r.data, etag: r.etag };
    },
    retry: retryNot4xx,
    staleTime: 0,
  });
}

export function useAdminOrders(q: string, status: string) {
  return useInfiniteQuery({
    queryKey: adminKeys.orders(q, status),
    queryFn: ({ pageParam }) =>
      api<Page<AdminOrderRow>>("/admin/orders", { query: { q: q || undefined, status: status || undefined, cursor: pageParam || undefined, limit: 24 } }),
    initialPageParam: "",
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    placeholderData: keepPreviousData,
    retry: retryNot4xx,
  });
}

export function useAdminOrder(id: string | undefined) {
  return useQuery({
    queryKey: adminKeys.order(id ?? ""),
    enabled: !!id,
    queryFn: () => api<Order>(`/admin/orders/${encodeURIComponent(id ?? "")}`),
    retry: retryNot4xx,
  });
}

export function useAdminReviews(status: string) {
  return useInfiniteQuery({
    queryKey: adminKeys.reviews(status),
    queryFn: ({ pageParam }) =>
      api<Page<AdminReview>>("/admin/reviews", { query: { status: status || undefined, cursor: pageParam || undefined, limit: 24 } }),
    initialPageParam: "",
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    placeholderData: keepPreviousData,
    retry: retryNot4xx,
  });
}

/* ---------- Mutations ---------- */

export function useCreateProduct() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: ProductInput): Promise<VersionedProduct> => {
      const r = await apiWithEtag<AdminProduct>("/admin/products", { method: "POST", body: input });
      return { product: r.data, etag: r.etag };
    },
    onSuccess: (v) => {
      qc.setQueryData(adminKeys.product(v.product.id), v);
      void qc.invalidateQueries({ queryKey: adminKeys.productsAll });
      void qc.invalidateQueries({ queryKey: adminKeys.summary });
    },
  });
}

/**
 * Saves with `If-Match`. A `concurrent_edit` 409 surfaces as an `ApiError` the editor turns into a dialog;
 * the form is never reset here.
 */
export function useSaveProduct(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (vars: { input: ProductInput; etag: string | null }): Promise<VersionedProduct> => {
      const r = await apiWithEtag<AdminProduct>(`/admin/products/${encodeURIComponent(id)}`, {
        method: "PUT",
        body: vars.input,
        ifMatch: vars.etag,
      });
      return { product: r.data, etag: r.etag };
    },
    onSuccess: (v) => {
      qc.setQueryData(adminKeys.product(id), v);
      void qc.invalidateQueries({ queryKey: adminKeys.productsAll });
      void qc.invalidateQueries({ queryKey: adminKeys.summary });
    },
  });
}

type StockResult = Variant & { stockOnHand: number; stockReserved: number };

/** Inline stock edit: the low-stock table and the open product update at once and roll back on error. */
export function useUpdateStock() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (v: { variantId: string; stockOnHand: number }) =>
      api<StockResult>(`/admin/variants/${encodeURIComponent(v.variantId)}/stock`, { method: "PATCH", body: { stockOnHand: v.stockOnHand } }),
    onMutate: async (v) => {
      await qc.cancelQueries({ queryKey: adminKeys.summary });
      const prev = qc.getQueryData<AdminSummary>(adminKeys.summary);
      if (prev) {
        qc.setQueryData<AdminSummary>(adminKeys.summary, {
          ...prev,
          lowStock: prev.lowStock.map((r) => (r.variantId === v.variantId ? { ...r, available: v.stockOnHand } : r)),
        });
      }
      return { prev };
    },
    onError: (_e, _v, ctx) => {
      if (ctx?.prev) qc.setQueryData(adminKeys.summary, ctx.prev);
    },
    onSettled: () => {
      void qc.invalidateQueries({ queryKey: adminKeys.summary });
      void qc.invalidateQueries({ queryKey: adminKeys.productsAll });
      void qc.invalidateQueries({ queryKey: ["admin", "product"] });
    },
  });
}

type OrderListCache = InfiniteData<Page<AdminOrderRow>>;

function patchOrderLists(qc: QueryClient, id: string, status: OrderStatus): [readonly unknown[], unknown][] {
  const snapshots = qc.getQueriesData<OrderListCache>({ queryKey: adminKeys.ordersAll });
  qc.setQueriesData<OrderListCache>({ queryKey: adminKeys.ordersAll }, (old) =>
    old ? { ...old, pages: old.pages.map((p) => ({ ...p, items: p.items.map((o) => (o.id === id ? { ...o, status } : o)) })) } : old,
  );
  return snapshots;
}

export function useOrderStatus(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (v: { status: OrderStatus; note?: string }) =>
      api<Order>(`/admin/orders/${encodeURIComponent(id)}/status`, { method: "POST", body: { status: v.status, note: v.note || undefined } }),
    onMutate: async (v) => {
      await qc.cancelQueries({ queryKey: adminKeys.order(id) });
      const prev = qc.getQueryData<Order>(adminKeys.order(id));
      const lists = patchOrderLists(qc, id, v.status);
      if (prev) {
        const event: OrderEvent = { status: v.status, note: v.note || null, createdAt: new Date().toISOString() };
        qc.setQueryData<Order>(adminKeys.order(id), { ...prev, status: v.status, events: [...prev.events, event] });
      }
      return { prev, lists };
    },
    onError: (_e, _v, ctx) => {
      if (!ctx) return;
      if (ctx.prev) qc.setQueryData(adminKeys.order(id), ctx.prev);
      for (const [key, data] of ctx.lists) qc.setQueryData(key, data);
    },
    onSuccess: (order) => qc.setQueryData(adminKeys.order(id), order),
    onSettled: () => {
      void qc.invalidateQueries({ queryKey: adminKeys.order(id) });
      void qc.invalidateQueries({ queryKey: adminKeys.ordersAll });
      void qc.invalidateQueries({ queryKey: adminKeys.summary });
      void qc.invalidateQueries({ queryKey: adminKeys.productsAll });
    },
  });
}

type ReviewListCache = InfiniteData<Page<AdminReview>>;

export function useSetReviewStatus() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (v: { id: string; status: ReviewStatus }) =>
      api<Review>(`/admin/reviews/${encodeURIComponent(v.id)}`, { method: "PATCH", body: { status: v.status } }),
    onMutate: async (v) => {
      await qc.cancelQueries({ queryKey: adminKeys.reviewsAll });
      const snapshots = qc.getQueriesData<ReviewListCache>({ queryKey: adminKeys.reviewsAll });
      qc.setQueriesData<ReviewListCache>({ queryKey: adminKeys.reviewsAll }, (old) =>
        old ? { ...old, pages: old.pages.map((p) => ({ ...p, items: p.items.map((r) => (r.id === v.id ? { ...r, status: v.status } : r)) })) } : old,
      );
      return { snapshots };
    },
    onError: (_e, _v, ctx) => {
      for (const [key, data] of ctx?.snapshots ?? []) qc.setQueryData(key, data);
    },
    onSettled: () => void qc.invalidateQueries({ queryKey: adminKeys.reviewsAll }),
  });
}

export type { Category, Order };
