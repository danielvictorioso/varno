import type { Order, ReturnRequest, ShipmentEventStatus } from "@/api/types";
import type { Step } from "@/features/care/Timeline";
import { formatDayMonth, STATUS_LABEL } from "@/lib/format";

const SEQ: ShipmentEventStatus[] = ["label_created", "in_transit", "out_for_delivery", "delivered"];
export const SHIPMENT_LABEL: Record<ShipmentEventStatus, string> = {
  label_created: "Label created",
  in_transit: "In transit",
  out_for_delivery: "Out for delivery",
  delivered: "Delivered",
  exception: "Delivery exception",
};
export const CARRIER_NAME = { ups: "UPS", fedex: "FedEx", usps: "USPS", dhl: "DHL" } as const;

const TERMINAL = new Set(["delivered", "cancelled", "expired"]);

/** Checkpoints for an order: the carrier's scans when there is a shipment, otherwise the order's own status history. */
export function orderSteps(order: Order): Step[] {
  const sh = order.shipment;
  if (sh) {
    const events = [...sh.events].sort((a, b) => new Date(a.occurredAt).getTime() - new Date(b.occurredAt).getTime());
    const delivered = events.some((e) => e.status === "delivered");
    const steps: Step[] = events.map((e, i) => ({
      key: `${e.status}-${i}`,
      label: SHIPMENT_LABEL[e.status],
      detail: [e.location, e.note].filter(Boolean).join(" - ") || null,
      time: e.occurredAt,
      state: i === events.length - 1 && !delivered ? "current" : "done",
      exception: e.status === "exception",
    }));
    const reached = Math.max(-1, ...events.map((e) => SEQ.indexOf(e.status)));
    for (const s of SEQ.slice(reached + 1))
      steps.push({ key: `future-${s}`, label: SHIPMENT_LABEL[s], detail: s === "delivered" && sh.estimatedDelivery ? `Expected ${formatDayMonth(sh.estimatedDelivery)}` : null, state: "future" });
    return steps;
  }
  const done = TERMINAL.has(order.status);
  const steps: Step[] = order.events.map((e, i) => ({
    key: `${e.status}-${i}`,
    label: STATUS_LABEL[e.status] ?? e.status,
    detail: e.note,
    time: e.createdAt,
    state: i === order.events.length - 1 && !done ? "current" : "done",
  }));
  if (order.status === "paid" || order.status === "fulfilled") steps.push({ key: "future-shipped", label: "Shipped", detail: "We dispatch within two business days.", state: "future" });
  return steps;
}

const RETURN_SEQ = ["requested", "approved", "received", "refunded"] as const;
const RETURN_STEP_LABEL = { requested: "Requested", approved: "Approved", received: "Received", refunded: "Refunded", rejected: "Not approved", cancelled: "Cancelled" } as const;

/** Status history for a return: what happened, the step it is on, and what is left. */
export function returnSteps(r: ReturnRequest): Step[] {
  const first: Step = { key: "requested", label: RETURN_STEP_LABEL.requested, time: r.createdAt, state: r.status === "requested" ? "current" : "done" };
  if (r.status === "requested") return [first, ...RETURN_SEQ.slice(1).map((s): Step => ({ key: s, label: RETURN_STEP_LABEL[s], state: "future" }))];
  if (r.status === "rejected" || r.status === "cancelled") return [first, { key: r.status, label: RETURN_STEP_LABEL[r.status], time: r.updatedAt, state: "done", exception: r.status === "rejected" }];
  const at = RETURN_SEQ.indexOf(r.status);
  return RETURN_SEQ.map((s, i): Step => ({
    key: s,
    label: RETURN_STEP_LABEL[s],
    time: i === 0 ? r.createdAt : i === at ? r.updatedAt : null,
    state: i < at || (i === at && r.status === "refunded") ? "done" : i === at ? "current" : "future",
  }));
}

/** True while the return window is open and something on the order is still returnable. */
export function isReturnOpen(order: Order, now: number = Date.now()): boolean {
  return !!order.returnableUntil && new Date(order.returnableUntil).getTime() > now && order.items.some((it) => it.returnableQuantity > 0);
}
