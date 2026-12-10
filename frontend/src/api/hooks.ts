import { keepPreviousData, useInfiniteQuery, useMutation, useQuery, useQueryClient, type InfiniteData } from "@tanstack/react-query";
import { api } from "@/api/client";
import { ApiError } from "@/api/errors";
import type { Category, ListingFilters, NewReview, Order, OrderSummary, Page, PaymentsConfig, ProductCard, ProductDetail, ProductsPage, Review, ReviewSort, ReviewsPage, User } from "@/api/types";
import { toApiQuery } from "@/lib/listingParams";
import type { Collection, CollectionCard, RelatedProducts } from "@/api/types";

export const PAGE_SIZE = 12;

export function useCategories() {
  return useQuery({ queryKey: ["categories"], queryFn: () => api<Category[]>("/categories"), staleTime: 5 * 60_000 });
}

export function useProducts(category?: string, limit = PAGE_SIZE) {
  return useInfiniteQuery({
    queryKey: ["products", { category: category ?? null, limit }],
    queryFn: ({ pageParam }) =>
      api<Page<ProductCard>>("/products", { query: { category, cursor: pageParam || undefined, limit } }),
    initialPageParam: "",
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    placeholderData: keepPreviousData,
  });
}

export const LISTING_PAGE_SIZE = 24;

/** Search and category listing. The key holds the filters, so a change refetches while the previous page and facets stay on screen. */
export function useProductSearch(filters: ListingFilters, limit = LISTING_PAGE_SIZE, enabled = true) {
  return useInfiniteQuery({
    enabled,
    // One quick retry for a network or 5xx blip; a 4xx can never succeed, so it is shown at once.
    retry: (count, err) => !(err instanceof ApiError && err.status >= 400 && err.status < 500) && count < 1,
    retryDelay: 400,
    queryKey: ["products", "search", filters, limit],
    queryFn: ({ pageParam, signal }) =>
      api<ProductsPage>("/products", { query: { ...toApiQuery(filters), cursor: pageParam || undefined, limit }, signal }),
    initialPageParam: "",
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    placeholderData: keepPreviousData,
  });
}

export function useProduct(slug: string) {
  return useQuery({
    queryKey: ["product", slug],
    queryFn: () => api<ProductDetail>(`/products/${encodeURIComponent(slug)}`),
    retry: (count, err) => !(err instanceof ApiError && err.status === 404) && count < 2,
  });
}

export function usePaymentsConfig() {
  return useQuery({ queryKey: ["payments-config"], queryFn: () => api<PaymentsConfig>("/payments/config"), staleTime: Infinity });
}

const SESSION_FLAG = "varno.session";
/** The session cookie is httpOnly, so remember locally that a sign-in happened and skip the 401 probe for guests. */
function hasSession(): boolean {
  return localStorage.getItem(SESSION_FLAG) === "1";
}
export function markSession(on: boolean) {
  if (on) localStorage.setItem(SESSION_FLAG, "1");
  else localStorage.removeItem(SESSION_FLAG);
}

export function useMe() {
  return useQuery({
    queryKey: ["me"],
    queryFn: async () => {
      if (!hasSession()) return null;
      try {
        return await api<User>("/auth/me");
      } catch (e) {
        if (e instanceof ApiError && e.status === 401) {
          markSession(false);
          return null;
        }
        throw e;
      }
    },
    staleTime: 60_000,
  });
}

export function useAuthActions() {
  const qc = useQueryClient();
  const onAuth = (user: User) => {
    markSession(true);
    qc.setQueryData(["me"], user);
    void qc.invalidateQueries({ queryKey: ["cart"] });
    void qc.invalidateQueries({ queryKey: ["orders"] });
  };
  const login = useMutation({
    mutationFn: (b: { email: string; password: string }) => api<User>("/auth/login", { method: "POST", body: b }),
    onSuccess: onAuth,
  });
  const register = useMutation({
    mutationFn: (b: { email: string; password: string; displayName: string }) =>
      api<User>("/auth/register", { method: "POST", body: b }),
    onSuccess: onAuth,
  });
  const logout = useMutation({
    mutationFn: () => api<undefined>("/auth/logout", { method: "POST" }),
    onSuccess: () => {
      markSession(false);
      qc.setQueryData(["me"], null);
      qc.removeQueries({ queryKey: ["orders"] });
      qc.removeQueries({ queryKey: ["order"] });
      qc.removeQueries({ queryKey: ["wishlist"] });
      qc.removeQueries({ queryKey: ["returns"] });
      qc.removeQueries({ queryKey: ["return"] });
      void qc.invalidateQueries({ queryKey: ["cart"] });
    },
  });
  return { login, register, logout };
}

export function useOrders(enabled: boolean) {
  return useInfiniteQuery({
    queryKey: ["orders"],
    enabled,
    queryFn: ({ pageParam }) => api<Page<OrderSummary>>("/orders", { query: { cursor: pageParam || undefined, limit: 20 } }),
    initialPageParam: "",
    getNextPageParam: (last) => last.nextCursor ?? undefined,
  });
}

export function useOrder(number: string, token: string | null, opts: { poll?: boolean } = {}) {
  return useQuery({
    queryKey: ["order", number, token],
    queryFn: () => api<Order>(`/orders/${encodeURIComponent(number)}`, { query: { t: token ?? undefined } }),
    refetchInterval: opts.poll ? 1500 : false,
    retry: (count, err) => !(err instanceof ApiError && [401, 404].includes(err.status)) && count < 2,
  });
}

export function useReviews(slug: string, sort: ReviewSort) {
  return useInfiniteQuery({
    queryKey: ["reviews", slug, sort],
    queryFn: ({ pageParam, signal }) =>
      api<ReviewsPage>(`/products/${encodeURIComponent(slug)}/reviews`, { query: { sort, cursor: pageParam || undefined, limit: 10 }, signal }),
    initialPageParam: "",
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    placeholderData: keepPreviousData,
  });
}

/** Posts a review. The new row shows at the top at once, marked pending, and is rolled back if the server refuses it. */
export function useCreateReview(slug: string, sort: ReviewSort, authorName: string) {
  const qc = useQueryClient();
  const key = ["reviews", slug, sort] as const;
  return useMutation({
    mutationFn: (b: NewReview) => api<Review>(`/products/${encodeURIComponent(slug)}/reviews`, { method: "POST", body: b }),
    onMutate: async (b) => {
      await qc.cancelQueries({ queryKey: ["reviews", slug] });
      const previous = qc.getQueryData<InfiniteData<ReviewsPage>>(key);
      if (previous) {
        const optimistic: Review = { id: `pending-${Date.now()}`, ...b, authorName, createdAt: new Date().toISOString(), pending: true };
        qc.setQueryData<InfiniteData<ReviewsPage>>(key, {
          ...previous,
          pages: previous.pages.map((p, i) =>
            i === 0
              ? { ...p, items: [optimistic, ...p.items], viewer: { canReview: false, reason: "review_exists" } }
              : p,
          ),
        });
      }
      return { previous };
    },
    onError: (_e, _b, ctx) => {
      if (ctx?.previous) qc.setQueryData(key, ctx.previous);
    },
    onSettled: (_d, e) => {
      void qc.invalidateQueries({ queryKey: ["reviews", slug] });
      if (!e) {
        void qc.invalidateQueries({ queryKey: ["product", slug] });
        void qc.invalidateQueries({ queryKey: ["products"] });
      }
    },
  });
}

// Catalog depth (collections, related, compare). The imports below sit with the hooks that use them.
export function useCollections() {
  return useQuery({ queryKey: ["collections"], queryFn: () => api<CollectionCard[]>("/collections"), staleTime: 5 * 60_000 });
}

export function useCollection(slug: string) {
  return useQuery({
    queryKey: ["collection", slug],
    queryFn: () => api<Collection>(`/collections/${encodeURIComponent(slug)}`),
    retry: (count, err) => !(err instanceof ApiError && err.status === 404) && count < 2,
  });
}

export function useRelated(slug: string) {
  return useQuery({
    queryKey: ["related", slug],
    queryFn: () => api<RelatedProducts>(`/products/${encodeURIComponent(slug)}/related`),
    staleTime: 60_000,
  });
}

/** 2 or 3 slugs, returned in the order given. Fewer than two slugs sends nothing. */
export function useCompare(slugs: string[]) {
  return useQuery({
    queryKey: ["compare", slugs],
    enabled: slugs.length >= 2,
    queryFn: () => api<ProductDetail[]>("/products/compare", { query: { slugs: slugs.join(",") } }),
    retry: (count, err) => !(err instanceof ApiError && err.status >= 400 && err.status < 500) && count < 1,
  });
}
