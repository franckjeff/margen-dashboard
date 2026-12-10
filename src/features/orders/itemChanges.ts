import { mergeLines, type EntryLine } from "../orderEntry/orderTemplate";
import type { OrderLine } from "../../data/queries";

// How a spreadsheet's lines are saved on an order that already has items: added to them (the same item, size and
// custom name adds to its quantity), or in their place.
export type UploadMode = "add" | "replace";

const sameLine = (a: Pick<EntryLine, "item_id" | "size" | "custom_name">, b: Pick<EntryLine, "item_id" | "size" | "custom_name">) =>
  a.item_id === b.item_id && a.size === b.size && a.custom_name === b.custom_name;

// The changes that turn the order's current lines into what the upload asks for: lines to add, quantities to change
// and, when replacing, lines to remove. A line the order already has keeps its row, so its history reads as a
// quantity change rather than a removal and an addition.
export function planItemChanges(current: OrderLine[], incoming: EntryLine[], mode: UploadMode) {
  const wanted = mode === "add" ? mergeLines(current, incoming) : mergeLines([], incoming);
  const insert = wanted.filter((line) => !current.some((c) => sameLine(c, line)));
  const update = current.flatMap((c) => {
    const line = wanted.find((w) => sameLine(c, w));
    return line && line.quantity !== c.quantity ? [{ id: c.id, quantity: line.quantity }] : [];
  });
  const remove = current.filter((c) => !wanted.some((w) => sameLine(c, w))).map((c) => c.id);
  return { insert, update, remove };
}
