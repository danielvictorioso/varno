import { keepPreviousData, useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/api/client";
import { ApiError } from "@/api/errors";
import type { Category, Order, OrderSummary, Page, PaymentsConfig, ProductCard, ProductDetail, User } from "@/api/types";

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

export function useMe() {
  return useQuery({
    queryKey: ["me"],
    queryFn: async () => {
      try {
        return await api<User>("/auth/me");
      } catch (e) {
        if (e instanceof ApiError && e.status === 401) return null;
        throw e;
      }
    },
    staleTime: 60_000,
  });
}

export function useAuthActions() {
  const qc = useQueryClient();
  const onAuth = (user: User) => {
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
    mutationFn: () => api<void>("/auth/logout", { method: "POST" }),
    onSuccess: () => {
      qc.setQueryData(["me"], null);
      qc.removeQueries({ queryKey: ["orders"] });
      qc.removeQueries({ queryKey: ["order"] });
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
