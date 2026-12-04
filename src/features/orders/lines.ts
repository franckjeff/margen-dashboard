import type { Item, OrderLine } from "../../data/queries";
import { SIZES } from "../../lib/constants";

export type LineWithItem = OrderLine & { item: Item };

export const bySize = (a: { size: string }, b: { size: string }) => SIZES.indexOf(a.size) - SIZES.indexOf(b.size);
// Lines without a custom name first, then by name.
export const byCustomName = (a: { custom_name?: string | null }, b: { custom_name?: string | null }) =>
  (a.custom_name ?? "").localeCompare(b.custom_name ?? "");

// The name printed on a line's pieces as typed: spaces around it removed, empty meaning none. At most CUSTOM_NAME_MAX
// characters (the database checks it too).
export const CUSTOM_NAME_MAX = 40;
export const cleanCustomName = (text: string | null | undefined) => (text ?? "").trim() || null;

// An order's lines with their item, sorted by item name, size, then custom name.
export function orderLinesOf(lines: OrderLine[], items: Item[], orderId: string): LineWithItem[] {
  const byId = new Map(items.map((i) => [i.id, i]));
  return lines
    .filter((l) => l.order_id === orderId && byId.has(l.item_id))
    .map((l) => ({ ...l, item: byId.get(l.item_id)! }))
    .sort((a, b) => a.item.name.localeCompare(b.item.name) || bySize(a, b) || byCustomName(a, b));
}

export const sortBySize = <T extends { size: string }>(lines: T[]) => [...lines].sort(bySize);

// A quantity typed into a form: a whole number of 1 or more, or null.
export function parseQuantity(text: string) {
  const quantity = Number(text);
  return Number.isInteger(quantity) && quantity >= 1 ? quantity : null;
}
