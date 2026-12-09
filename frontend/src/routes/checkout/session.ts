import type { CheckoutResponse } from "@/api/types";

const KEY = "varno.checkout.key";
const ORDER = "varno.checkout.order";

export function checkoutKey(): string {
  let k = sessionStorage.getItem(KEY);
  if (!k) {
    k = crypto.randomUUID();
    sessionStorage.setItem(KEY, k);
  }
  return k;
}
export function freshKey(): void {
  sessionStorage.removeItem(KEY);
}
export function saveOrder(o: CheckoutResponse): void {
  sessionStorage.setItem(ORDER, JSON.stringify(o));
}
export function loadOrder(): CheckoutResponse | null {
  try {
    const raw = sessionStorage.getItem(ORDER);
    if (!raw) return null;
    const o = JSON.parse(raw) as CheckoutResponse;
    return new Date(o.reservationExpiresAt).getTime() > Date.now() ? o : null;
  } catch {
    return null;
  }
}
export function clearCheckout(): void {
  sessionStorage.removeItem(KEY);
  sessionStorage.removeItem(ORDER);
}

export function shippingCents(method: "standard" | "express", subtotal: number, threshold: number): number {
  if (method === "express") return 2800;
  return subtotal >= threshold ? 0 : 1200;
}
