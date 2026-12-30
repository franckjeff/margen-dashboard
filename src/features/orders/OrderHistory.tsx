import { type ReactNode, useState } from "react";
import { Count, DateTime } from "../../components/ui";
import { useOrderHistory, type OrderEvent } from "../../data/queries";
import { ORDER_STATUSES } from "../../lib/constants";
import { ORDER_STEPS } from "../../lib/statusFlow";
import { formatDay } from "../../lib/format";
import { formatMoney, asCurrency } from "../prices/pricing";

// Fields the order_events trigger records, in the order they're listed.
const AUDIT_FIELDS: Record<string, string> = {
  margen_order_id: "Margen order ID",
  factory_order_id: "Factory order ID",
  organization: "Organization",
  factory: "Factory",
  order_status: "Order status",
  production_status: "Production status",
  job_sheet_approved: "Job sheet approved",
  pi_approved: "PI approved",
  artwork_approved: "Artwork approved",
  estimated_ship_date: "Estimated shipping date",
  actual_ship_date: "Actual shipping date",
  shipping_method: "Shipping method",
  tracking_number: "Tracker",
  archived_at: "Archived",
  hi_vis: "Hi-Vis",
  heavyweight: "Heavyweight",
  add_ons: "Add-ons",
  delivery_name: "Recipient",
  delivery_phone: "Recipient's phone",
  delivery_address_line1: "Delivery address line 1",
  delivery_address_line2: "Delivery address line 2",
  delivery_city: "Delivery city",
  delivery_state: "Delivery state / region",
  delivery_postal_code: "Delivery postal code",
  delivery_country: "Delivery country",
  delivery_note: "Shipping note",
  needed_by: "Needed by",
  race_name: "Race",
  race_date: "Race date",
  price: "Price before shipping",
  shipping_cost: "Shipping",
  design_fee: "Design",
  discount_percent: "Discount (%)",
  discount_amount: "Discount (amount off)",
  discount_reason: "Discount reason",
  currency: "Currency",
};
const AUDIT_ACTIONS: Record<string, string> = {
  created: "added the order",
  deleted: "deleted the order",
  item_added: "added an item",
  item_changed: "changed an item",
  item_removed: "removed an item",
  file_added: "added a file",
  file_deleted: "deleted a file",
};
const FILE_PARTS: Record<string, string> = { artwork: "MARGEN Files", margen: "MARGEN Files", document: "Job sheet or PI", factory_artwork: "Factory artwork", factory: "Factory Files" };

// Statuses that no longer exist, which older changes still hold. Orders had a separate production status until 1.37.0.
const OLD_ORDER_STATUSES: Record<string, string> = { received: "Received", accepted: "Ready for prod", done: "Done", on_hold: "On hold" };
const OLD_PRODUCTION_STATUSES: Record<string, string> = {
  received: "Received",
  accepted: "Accepted",
  artwork_in_progress: "Artwork in progress",
  in_printing_queue: "In printing queue",
  sewing: "Sewing",
  trimming: "Trimming",
  shipped: "Shipped",
};

// currency: what an amount is in (an order's price, shipping and design fee); USD for changes from before currencies.
export function auditValue(field: string, value: unknown, currency: unknown = "USD"): string {
  if (field === "order_status") return ORDER_STATUSES[value as string] ?? OLD_ORDER_STATUSES[value as string] ?? String(value);
  if (field === "production_status") return value ? (OLD_PRODUCTION_STATUSES[value as string] ?? String(value)) : "Not started";
  if (field === "archived_at" || field === "hi_vis" || field === "heavyweight") return value ? "Yes" : "No";
  // The add-ons ticked, named with their style when the change was made.
  if (field === "add_ons") return Array.isArray(value) && value.length ? value.join(", ") : "None";
  if (value == null) return field === "design_fee" ? "No design" : field === "price" || field === "shipping_cost" ? "Not known" : "None";
  if (field === "discount_percent") return `${Number(value)}%`;
  if (field === "discount_amount") return formatMoney(Number(value), asCurrency(currency));
  if (field === "price" || field === "shipping_cost" || field === "design_fee") return formatMoney(Number(value), asCurrency(currency));
  if (field.endsWith("_ship_date") || field === "needed_by" || field === "race_date") return formatDay(String(value));
  return String(value);
}

const Arrow = () => <span className="muted">→</span>;

type Diff<T = unknown> = { from?: T; to?: T };

// Change lines for an item_added / item_changed / item_removed event. Events from before custom names have no
// custom_name.
function lineChanges(e: OrderEvent): ReactNode {
  const { item, size, quantity, custom_name: name = {} } = e.changes as { item: Diff; size: Diff; quantity: Diff; custom_name?: Diff };
  const named = (side: "from" | "to") => (name[side] ? `, "${String(name[side])}"` : "");
  if (e.action !== "item_changed") {
    const side = e.action === "item_added" ? "to" : "from";
    return (
      <li>
        {String(item[side])}, size {String(size[side])}
        {named(side)} <span className="muted">×</span> {String(quantity[side])}
      </li>
    );
  }
  const shown = (value: unknown) => (value === null || value === undefined || value === "" ? "none" : String(value));
  const diff = (label: string, { from, to }: Diff) =>
    (from ?? null) === (to ?? null) ? null : (
      <li key={label}>
        <span className="muted">{label}:</span> {shown(from)} <Arrow /> {shown(to)}
      </li>
    );
  return (
    <>
      <li>
        {String(item.from)}, size {String(size.from)}
        {named("from")}
      </li>
      {diff("Item", item)}
      {diff("Size", size)}
      {diff("Custom name", name)}
      {diff("Quantity", quantity)}
    </>
  );
}

function fieldChanges(e: OrderEvent, told: string[]): ReactNode[] {
  return Object.keys(AUDIT_FIELDS)
    .filter((field) => field in e.changes && !told.includes(field))
    // An amount's currency is shown only when it changed.
    .filter((field) => field !== "currency" || e.changes.currency.from !== e.changes.currency.to)
    .map((field) => {
      const { from, to } = e.changes[field];
      const cur = (e.changes.currency ?? {}) as { from?: unknown; to?: unknown };
      return (
        <li key={field}>
          <span className="muted">{AUDIT_FIELDS[field]}:</span>{" "}
          {e.action === "created" || field.endsWith("_approved") ? (
            auditValue(field, to, cur.to)
          ) : (
            <>
              {auditValue(field, from, cur.from)} <Arrow /> {auditValue(field, to, cur.to)}
            </>
          )}
        </li>
      );
    });
}

// What happened, as a sentence after the person's name, and the changes it already tells, which aren't listed under it.
export function sentenceOf(e: Pick<OrderEvent, "action" | "changes">): { text: string; told: string[] } {
  if (e.action !== "updated") return { text: AUDIT_ACTIONS[e.action] ?? e.action, told: [] };
  const { order_status: status, factory, archived_at: archived } = e.changes;
  for (const [field, what] of [["job_sheet_approved", "job sheet"], ["pi_approved", "PI"], ["artwork_approved", "artwork"]])
    if (e.changes[field]?.to) return { text: `approved the ${what}`, told: ["order_status"] };
  if (status) {
    const [from, to] = [String(status.from), String(status.to)];
    if (from === "new" && to === "sent_to_factory" && factory?.to) return { text: `sent it to ${String(factory.to)}`, told: ["order_status", "factory"] };
    if (to === "in_production" && from === "artwork_approved") return { text: "started production", told: ["order_status"] };
    if (to === "shipped") return { text: "marked it shipped", told: ["order_status"] };
    if (to === "cancelled") return { text: "cancelled it", told: ["order_status"] };
    const [was, is] = [ORDER_STEPS.indexOf(from), ORDER_STEPS.indexOf(to)];
    if (was >= 0 && is >= 0) return { text: `moved it ${is < was ? "back " : ""}to ${ORDER_STATUSES[to]}`, told: ["order_status"] };
  }
  if (archived) return { text: archived.to ? "archived it" : "unarchived it", told: ["archived_at"] };
  return { text: "changed the order", told: [] };
}

// How many show before "Show all".
const FIRST = 6;

// Every change to the order, newest first, with who made it. Written by database triggers.
export function OrderHistory({ orderId }: { orderId: string }) {
  const events = useOrderHistory(orderId);
  const own = events.data ?? [];
  const [all, setAll] = useState(false);
  return (
    <>
      <h2>
        History <Count n={own.length} />
      </h2>
      {own.length ? (
        <ol className="order-history">
          {(all ? own : own.slice(0, FIRST)).map((e) => {
            const { text, told } = sentenceOf(e);
            const changes = e.action.startsWith("item_")
              ? lineChanges(e)
              : e.action.startsWith("file_")
                ? (
                    <li>
                      <span className="muted">{FILE_PARTS[String(e.changes.part?.to)] ?? String(e.changes.part?.to)}:</span>{" "}
                      {String(e.changes.name?.to)}
                    </li>
                  )
                : fieldChanges(e, told);
            const hasChanges = Array.isArray(changes) ? changes.length > 0 : true;
            return (
              <li key={e.id}>
                <p>
                  <span className="strong">{e.changed_by_name ?? e.author?.email ?? "System"}</span> {text}
                </p>
                <p className="muted small">
                  <DateTime value={e.changed_at} />
                </p>
                {hasChanges &&
                  // A new order lists everything it started with: only for those who ask.
                  (e.action === "created" ? (
                    <details>
                      <summary>What it started with</summary>
                      <ul className="audit-changes">{changes}</ul>
                    </details>
                  ) : (
                    <ul className="audit-changes">{changes}</ul>
                  ))}
              </li>
            );
          })}
        </ol>
      ) : (
        <p className="empty">{events.isPending ? "Loading…" : "No changes recorded yet."}</p>
      )}
      {!all && own.length > FIRST && (
        <button type="button" className="link-button" onClick={() => setAll(true)}>
          Show all {own.length}
        </button>
      )}
    </>
  );
}
