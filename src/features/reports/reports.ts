import type { Factory, OrderMatch, Organization, ReportOrder } from "../../data/queries";
import { orderOrganizationName } from "../../lib/format";
import { ORDER_STATUSES, PRODUCTION_STATUSES, productionLabel } from "../../lib/constants";
import { byCustomName, bySize } from "../orders/lines";

// What the filters offer to choose from.
export type ReportOptions = { organizations: Organization[]; factories: Factory[] };
export type FilterValues = Record<string, string>; // "" or missing means all

export type Filter =
  | { name: string; label: string; type: "select"; options: [value: string, label: string][] }
  | { name: string; label: string; type: "date" }
  // Part of a Margen or factory order ID; the page suggests the Margen order IDs that contain what's typed.
  | { name: string; label: string; type: "order_id"; placeholder: string };

// One spreadsheet column: heading, how a row becomes the cell's value, and the column width.
type Column<R> = [heading: string, value: (row: R) => string | number | Date, width: number];

export type Report<R = unknown> = {
  id: string;
  title: string;
  description: string;
  noun: [one: string, many: string];
  fileName: string;
  filters: (options: ReportOptions) => Filter[];
  // Which orders match the filters, for the database to count and load.
  match: (filters: FilterValues) => OrderMatch;
  // Whether each order comes with its lines (item, size and quantity).
  withLines: boolean;
  // The spreadsheet rows the matching orders become, newest order first.
  rows: (orders: ReportOrder[]) => R[];
  columns: Column<R>[];
};

// The start of a "YYYY-MM-DD" day on the user's local calendar, as a timestamp; with after, the start of the next day.
export function dayStart(day: string, after = 0) {
  const start = new Date(`${day}T00:00:00`);
  start.setDate(start.getDate() + after);
  return start.toISOString();
}

// A "YYYY-MM-DD" day as a spreadsheet date on that same day, or an empty cell.
const sheetDay = (day: string | null) => (day ? new Date(`${day}T00:00:00`) : "");

const shippingColumns = <R>(orderOf: (row: R) => ReportOrder): Column<R>[] => [
  ["Estimated shipping date", (r) => sheetDay(orderOf(r).estimated_ship_date), 14],
  ["Actual shipping date", (r) => sheetDay(orderOf(r).actual_ship_date), 14],
  ["Shipping method", (r) => orderOf(r).shipping_method ?? "", 20],
  ["Tracker", (r) => orderOf(r).tracking_number ?? "", 24],
];

// "none" picks the orders without one.
const pickedOrNone = (value?: string) => (!value ? undefined : value === "none" ? null : value);

const orderReport: Report<ReportOrder> = {
  id: "orders",
  title: "Order report",
  description: "Every order with its IDs, organization, factory, statuses, shipping details and date added.",
  noun: ["order", "orders"],
  fileName: "margen-order-report",
  filters: ({ organizations, factories }) => [
    {
      name: "organization_id",
      label: "Organization",
      type: "select",
      options: [
        ["", "All organizations"],
        ...organizations.map((o): [string, string] => [o.id, o.name]).sort((a, b) => a[1].localeCompare(b[1])),
        ["none", "No organization"],
      ],
    },
    {
      name: "factory_id",
      label: "Factory",
      type: "select",
      options: [["", "All factories"], ...factories.map((f): [string, string] => [f.id, f.name]), ["none", "Not assigned"]],
    },
    { name: "order_status", label: "Order status", type: "select", options: [["", "All order statuses"], ...Object.entries(ORDER_STATUSES)] },
    {
      name: "production_status",
      label: "Production status",
      type: "select",
      options: [["", "All production statuses"], ["not_started", "Not started"], ...Object.entries(PRODUCTION_STATUSES)],
    },
    { name: "from", label: "Added from", type: "date" },
    { name: "to", label: "Added to", type: "date" },
  ],
  // The dates include both days, on the user's local calendar.
  match: (f) => ({
    organization_id: pickedOrNone(f.organization_id),
    factory_id: pickedOrNone(f.factory_id),
    order_status: f.order_status || undefined,
    production_status: !f.production_status ? undefined : f.production_status === "not_started" ? null : f.production_status,
    added_from: f.from ? dayStart(f.from) : undefined,
    added_before: f.to ? dayStart(f.to, 1) : undefined,
  }),
  withLines: false,
  rows: (orders) => orders,
  columns: [
    ["Margen order ID", (o) => o.margen_order_id, 22],
    ["Factory order ID", (o) => o.factory_order_id ?? "", 18],
    ["Organization", (o) => orderOrganizationName(o) ?? "", 30],
    ["Factory", (o) => o.factory?.name ?? "", 24],
    ["Order status", (o) => ORDER_STATUSES[o.order_status], 14],
    ["Production status", (o) => productionLabel(o.production_status), 20],
    ...shippingColumns<ReportOrder>((o) => o),
    ["Pieces", (o) => o.pieces, 10],
    // In the order's currency (USD or HKD), as saved on the order; empty when it hasn't been priced, or the shipping
    // isn't known yet. Amounts in different currencies are never added together.
    ["Currency", (o) => (o.price ? (o.price.currency ?? "USD") : ""), 10],
    ["Price before discount and shipping", (o) => o.price?.subtotal ?? "", 16],
    ["Discount", (o) => (o.price?.subtotal != null ? (o.price.discount ?? 0) : ""), 12],
    ["Shipping", (o) => o.price?.shipping_cost ?? "", 12],
    [
      "Total",
      (o) =>
        o.price?.subtotal != null && o.price.shipping_cost != null
          ? Math.round((o.price.subtotal - (o.price.discount ?? 0) + o.price.shipping_cost) * 100) / 100
          : "",
      12,
    ],
    ["Added", (o) => new Date(o.created_at), 14],
  ],
};

type DetailRow = { order: ReportOrder; line: ReportOrder["lines"][number] | null };

const orderDetailReport: Report<DetailRow> = {
  id: "order_detail",
  title: "Order detail report",
  description:
    "Orders with all their details and every item ordered: one row per item, size and custom name. Search for an order ID, or leave it empty for every order.",
  noun: ["order", "orders"],
  fileName: "margen-order-detail",
  filters: () => [{ name: "order", label: "Order ID", type: "order_id", placeholder: "Margen or factory order ID" }],
  // Matches any part of the Margen or factory order ID, ignoring case.
  match: (f) => ({ order_id_contains: f.order?.trim() || undefined }),
  withLines: true,
  // One spreadsheet row per order line, by item name, size, then custom name; an order without items still gets a row.
  rows: (orders) =>
    orders.flatMap((order): DetailRow[] => {
      const lines = [...order.lines].sort((a, b) => a.item.name.localeCompare(b.item.name) || bySize(a, b) || byCustomName(a, b));
      return lines.length ? lines.map((line) => ({ order, line })) : [{ order, line: null }];
    }),
  columns: [
    ["Margen order ID", ({ order }) => order.margen_order_id, 22],
    ["Factory order ID", ({ order }) => order.factory_order_id ?? "", 18],
    ["Organization", ({ order }) => orderOrganizationName(order) ?? "", 30],
    ["Factory", ({ order }) => order.factory?.name ?? "", 24],
    ["Order status", ({ order }) => ORDER_STATUSES[order.order_status], 14],
    ["Production status", ({ order }) => productionLabel(order.production_status), 20],
    ...shippingColumns<DetailRow>(({ order }) => order),
    ["Added", ({ order }) => new Date(order.created_at), 14],
    ["Item ID", ({ line }) => line?.item.item_code ?? "", 18],
    ["Item", ({ line }) => line?.item.name ?? "", 26],
    ["Size", ({ line }) => line?.size ?? "", 8],
    ["Quantity", ({ line }) => line?.quantity ?? "", 10],
    ["Custom name", ({ line }) => line?.custom_name ?? "", 20],
  ],
};

// Each report is typed by its own row shape; the page only passes those rows back to the same report.
const anyRows = <R>(report: Report<R>) => report as unknown as Report;

// Add a new report by adding an entry here.
export const REPORTS: Report[] = [anyRows(orderReport), anyRows(orderDetailReport)];

// The spreadsheet's rows of cell values, after the heading row.
export function reportCells(report: Report, orders: ReportOrder[]) {
  return report.rows(orders).map((row) => report.columns.map(([, value]) => value(row)));
}
