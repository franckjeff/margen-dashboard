import { ORDER_STATUSES } from "./constants";

// The status flow, as the database enforces it (supabase/migrations/20261226100000_one_order_status.sql), so buttons
// and menus offer only the changes it will accept. Nobody jumps a step, admins included.

type FlowOrder = { order_status: string; factory_id?: string | null; archived_at?: string | null };

// The steps in order. Cancelled sits beside them: any step before Shipped can go there.
export const ORDER_STEPS = ["new", "sent_to_factory", "factory_accepted", "artwork_approved", "in_production", "shipped"];

// The moves that are the factory's own; the others are MARGEN's (which can make these too, for a factory that doesn't
// use the Dashboard).
const FACTORY_MOVES = [
  ["artwork_approved", "in_production"],
  ["in_production", "shipped"],
];
const isFactoryMove = (from: string, to: string) => FACTORY_MOVES.some(([a, b]) => (a === from && b === to) || (a === to && b === from));

// The statuses an order can be given now, its current one first: the next step, the one before to undo a mistake, and
// Cancelled for admins.
export function orderStatusChoices(order: FlowOrder, admin: boolean): string[] {
  const now = order.order_status;
  const at = ORDER_STEPS.indexOf(now);
  if (order.archived_at || at < 0) return [now];
  const steps = [ORDER_STEPS[at - 1], ORDER_STEPS[at + 1]].filter((s) => s && (admin || isFactoryMove(now, s)));
  return [now, ...steps, ...(admin && now !== "shipped" ? ["cancelled"] : [])];
}

// Menu labels for the choices, in flow order.
export const orderStatusLabels = (order: FlowOrder, admin: boolean) => {
  const allowed = orderStatusChoices(order, admin);
  return Object.fromEntries(Object.entries(ORDER_STATUSES).filter(([key]) => allowed.includes(key)));
};

// What an order's next step is, as the one main button at the top of its page. Nothing for a shipped, cancelled or
// archived order, nor for a factory when the next step is MARGEN's, nor while a file must be approved (approvalStepOf).
const STEP_LABELS: Record<string, [admin: string, factory: string]> = {
  sent_to_factory: ["Send to factory", ""],
  in_production: ["Start production", "Start production"],
  shipped: ["Mark shipped", "Mark shipped"],
};
export function nextOrderStep(order: FlowOrder, admin: boolean): { label: string; to: string } | null {
  const to = ORDER_STEPS[ORDER_STEPS.indexOf(order.order_status) + 1];
  if (!to || !(to in STEP_LABELS) || !ORDER_STEPS.includes(order.order_status) || !orderStatusChoices(order, admin).includes(to)) return null;
  return { label: STEP_LABELS[to][admin ? 0 : 1], to };
}

// The file MARGEN must approve for the order to move on: the factory's job sheet or PI, then its artwork. Nobody can skip
// one, admins included.
export type ApprovalStep = "document" | "artwork";
export const approvalStepOf = (order: FlowOrder): ApprovalStep | null =>
  order.archived_at ? null : order.order_status === "sent_to_factory" ? "document" : order.order_status === "factory_accepted" ? "artwork" : null;

// What must be filled in before an order is marked Shipped. The actual shipping date isn't needed: it becomes today's
// date if it's empty.
type ShippingDetails = { shipping_method: string | null; tracking_number: string | null };
export function missingToShip(order: ShippingDetails): string[] {
  const missing: string[] = [];
  if (!order.shipping_method?.trim()) missing.push("the shipping method");
  if (!order.tracking_number?.trim()) missing.push("the tracker");
  return missing;
}

// Whether the order can be moved to another factory now: it then goes back to Sent to factory there. A New order gets
// its factory from Send to factory.
export const canChangeFactory = (order: FlowOrder) =>
  !order.archived_at && ["sent_to_factory", "factory_accepted", "artwork_approved", "in_production"].includes(order.order_status);

// Whether the factory can be taken off, which makes the order New again: not once its artwork is approved.
export const canRemoveFactory = (order: FlowOrder) => ["sent_to_factory", "factory_accepted"].includes(order.order_status);

// Only Shipped orders can be archived; an archived order's status and factory don't change until it is unarchived.
export const canArchive = (order: FlowOrder) => order.order_status === "shipped";
