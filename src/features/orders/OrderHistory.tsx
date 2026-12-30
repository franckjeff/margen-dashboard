import type { ReactNode } from "react";
import { Count, DateTime } from "../../components/ui";
import { useOrderHistory, type OrderEvent } from "../../data/queries";
import { ORDER_STATUSES } from "../../lib/constants";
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
  created: "Created",
  updated: "Changed",
  deleted: "Deleted",
  item_added: "Item added",
  item_changed: "Item changed",
  item_removed: "Item removed",
  file_added: "File added",
  file_deleted: "File deleted",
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

function fieldChanges(e: OrderEvent): ReactNode[] {
  return Object.keys(AUDIT_FIELDS)
    .filter((field) => field in e.changes)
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

// Every change to the order, newest first, with who made it. Written by database triggers.
export function OrderHistory({ orderId }: { orderId: string }) {
  const events = useOrderHistory(orderId);
  const own = events.data ?? [];
  return (
    <>
      <h2>
        Order history <Count n={own.length} />
      </h2>
      {own.length ? (
        <ol className="notes-list">
          {own.map((e) => {
            const changes = e.action.startsWith("item_")
              ? lineChanges(e)
              : e.action.startsWith("file_")
                ? (
                    <li>
                      <span className="muted">{FILE_PARTS[String(e.changes.part?.to)] ?? String(e.changes.part?.to)}:</span>{" "}
                      {String(e.changes.name?.to)}
                    </li>
                  )
                : fieldChanges(e);
            const hasChanges = Array.isArray(changes) ? changes.length > 0 : true;
            return (
              <li key={e.id} className="note audit-event">
                <div className="note-meta">
                  <DateTime value={e.changed_at} />
                  <span className="note-author">{e.changed_by_name ?? e.author?.email ?? "System"}</span>
                </div>
                <p className="note-body strong">{AUDIT_ACTIONS[e.action]}</p>
                {hasChanges && <ul className="audit-changes">{changes}</ul>}
              </li>
            );
          })}
        </ol>
      ) : (
        <p className="empty">{events.isPending ? "Loading…" : "No changes recorded yet."}</p>
      )}
    </>
  );
}
