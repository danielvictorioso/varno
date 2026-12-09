import type { Cart } from "@/api/types";

/** Pure optimistic updates so the rollback behaviour is testable without React. */
export function withQuantity(cart: Cart, lineId: string, quantity: number): Cart {
  const lines = cart.lines.map((l) =>
    l.id === lineId ? { ...l, quantity, lineTotalCents: l.unitPriceCents * quantity } : l,
  );
  return recompute({ ...cart, lines });
}

export function withoutLine(cart: Cart, lineId: string): Cart {
  return recompute({ ...cart, lines: cart.lines.filter((l) => l.id !== lineId) });
}

function recompute(cart: Cart): Cart {
  return {
    ...cart,
    itemCount: cart.lines.reduce((n, l) => n + l.quantity, 0),
    subtotalCents: cart.lines.reduce((n, l) => n + l.lineTotalCents, 0),
  };
}

export function hasPriceChange(cart: Cart): boolean {
  return cart.lines.some((l) => l.currentPriceCents !== l.unitPriceCents);
}
