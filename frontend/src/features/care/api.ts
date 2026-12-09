import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/api/client";
import { ApiError } from "@/api/errors";
import type { NewReturn, Page, ProductCard, ReturnRequest } from "@/api/types";
import { useToast } from "@/components/primitives/Toast";

export const WISHLIST_IDS_KEY = ["wishlist", "ids"] as const;
export const WISHLIST_KEY = ["wishlist", "list"] as const;

/** One query paints every heart on the page. */
export function useWishlistIds(enabled = true) {
  return useQuery({ queryKey: WISHLIST_IDS_KEY, enabled, retry: false, staleTime: 60_000, queryFn: () => api<string[]>("/wishlist/ids") });
}

export function useWishlist(enabled = true) {
  return useQuery({ queryKey: WISHLIST_KEY, enabled, queryFn: () => api<ProductCard[]>("/wishlist") });
}

/** Saves or removes at once; a refusal puts the heart back and says so in a toast. */
export function useToggleWishlist() {
  const qc = useQueryClient();
  const toast = useToast();
  return useMutation({
    mutationFn: ({ productId, save }: { productId: string; save: boolean }) =>
      api<undefined>(`/wishlist/${encodeURIComponent(productId)}`, { method: save ? "PUT" : "DELETE" }),
    onMutate: async ({ productId, save }) => {
      await qc.cancelQueries({ queryKey: WISHLIST_IDS_KEY });
      const previousIds = qc.getQueryData<string[]>(WISHLIST_IDS_KEY);
      const previousList = qc.getQueryData<ProductCard[]>(WISHLIST_KEY);
      qc.setQueryData<string[]>(WISHLIST_IDS_KEY, (ids = []) => (save ? (ids.includes(productId) ? ids : [productId, ...ids]) : ids.filter((i) => i !== productId)));
      if (!save && previousList) qc.setQueryData<ProductCard[]>(WISHLIST_KEY, previousList.filter((p) => p.id !== productId));
      return { previousIds, previousList };
    },
    onError: (err, { save }, ctx) => {
      if (ctx?.previousIds) qc.setQueryData(WISHLIST_IDS_KEY, ctx.previousIds);
      if (ctx?.previousList) qc.setQueryData(WISHLIST_KEY, ctx.previousList);
      toast.show(
        err instanceof ApiError && err.code === "wishlist_limit"
          ? "Your wishlist is full at 100 pieces. Remove one to save another."
          : save
            ? "Couldn't save that piece. It was undone."
            : "Couldn't remove that piece. It was undone.",
        "error",
      );
    },
    onSettled: () => {
      void qc.invalidateQueries({ queryKey: WISHLIST_IDS_KEY });
      void qc.invalidateQueries({ queryKey: WISHLIST_KEY });
    },
  });
}

export function useReturns(enabled = true) {
  return useInfiniteQuery({
    queryKey: ["returns"],
    enabled,
    queryFn: ({ pageParam }) => api<Page<ReturnRequest>>("/returns", { query: { cursor: pageParam || undefined, limit: 20 } }),
    initialPageParam: "",
    getNextPageParam: (last) => last.nextCursor ?? undefined,
  });
}

export function useReturn(number: string, enabled = true) {
  return useQuery({
    queryKey: ["return", number],
    enabled,
    queryFn: () => api<ReturnRequest>(`/returns/${encodeURIComponent(number)}`),
    retry: (count, err) => !(err instanceof ApiError && [401, 404].includes(err.status)) && count < 2,
  });
}

/** `key` is the Idempotency-Key: the page keeps one per attempt so a double submit creates one return. */
export function useCreateReturn(orderNumber: string, onCreated?: (r: ReturnRequest) => void) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ body, key }: { body: NewReturn; key: string }) =>
      api<ReturnRequest>(`/orders/${encodeURIComponent(orderNumber)}/returns`, { method: "POST", body, headers: { "Idempotency-Key": key } }),
    onSuccess: (r) => {
      onCreated?.(r);
      void qc.invalidateQueries({ queryKey: ["returns"] });
      void qc.invalidateQueries({ queryKey: ["order"] });
    },
  });
}

export function useCancelReturn(number: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => api<ReturnRequest>(`/returns/${encodeURIComponent(number)}/cancel`, { method: "POST" }),
    onSuccess: (r) => {
      qc.setQueryData(["return", number], r);
      void qc.invalidateQueries({ queryKey: ["returns"] });
      void qc.invalidateQueries({ queryKey: ["order"] });
    },
  });
}

export const RETURN_STATUS_LABEL: Record<string, string> = {
  requested: "Requested",
  approved: "Approved",
  rejected: "Not approved",
  received: "Received",
  refunded: "Refunded",
  cancelled: "Cancelled",
};

export const RETURN_REASON_LABEL: Record<string, string> = {
  changed_mind: "Changed my mind",
  wrong_size: "Wrong size or fit",
  not_as_described: "Not as described",
  damaged: "Arrived damaged",
  other: "Something else",
};
