import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/api/client";
import { ApiError } from "@/api/errors";
import type { Cart } from "@/api/types";
import { withQuantity, withoutLine } from "@/features/cart/cartOps";
import { useToast } from "@/components/primitives/Toast";

export const CART_KEY = ["cart"] as const;

export function useCart() {
  return useQuery({ queryKey: CART_KEY, queryFn: () => api<Cart>("/cart"), staleTime: 30_000 });
}

export function useCartActions() {
  const qc = useQueryClient();
  const toast = useToast();

  const optimistic = (update: (c: Cart) => Cart) => async () => {
    await qc.cancelQueries({ queryKey: CART_KEY });
    const prev = qc.getQueryData<Cart>(CART_KEY);
    if (prev) qc.setQueryData(CART_KEY, update(prev));
    return { prev };
  };
  const rollback = (err: unknown, _vars: unknown, ctx?: { prev?: Cart }) => {
    if (ctx?.prev) qc.setQueryData(CART_KEY, ctx.prev);
    const msg =
      err instanceof ApiError && err.code === "out_of_stock"
        ? `Only ${err.errors[0]?.available ?? 0} available.`
        : err instanceof ApiError
          ? err.detail ?? err.title
          : "Couldn't update your cart.";
    toast.show(msg, "error");
  };

  const settle = (_d: unknown, err: unknown) => (err ? qc.invalidateQueries({ queryKey: CART_KEY }) : undefined);

  const add = useMutation({
    networkMode: "always",
    mutationFn: (v: { variantId: string; quantity: number }) => api<Cart>("/cart/items", { method: "POST", body: v }),
    onSuccess: (cart) => qc.setQueryData(CART_KEY, cart),
    onSettled: settle,
  });

  const setQuantity = useMutation({
    networkMode: "always",
    mutationFn: (v: { lineId: string; quantity: number }) =>
      api<Cart>(`/cart/items/${v.lineId}`, { method: "PATCH", body: { quantity: v.quantity } }),
    onMutate: (v) => optimistic((c) => withQuantity(c, v.lineId, v.quantity))(),
    onError: rollback,
    onSettled: settle,
    onSuccess: (cart) => qc.setQueryData(CART_KEY, cart),
  });

  const remove = useMutation({
    networkMode: "always",
    mutationFn: (v: { lineId: string }) => api<Cart>(`/cart/items/${v.lineId}`, { method: "DELETE" }),
    onMutate: (v) => optimistic((c) => withoutLine(c, v.lineId))(),
    onError: rollback,
    onSettled: settle,
    onSuccess: (cart) => qc.setQueryData(CART_KEY, cart),
  });

  return { add, setQuantity, remove };
}
