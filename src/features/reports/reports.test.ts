import type { Item, OrderLine, ReportOrder } from "../../data/queries";
import { orderLinesOf, parseQuantity } from "../orders/lines";
import { REPORTS, dayStart, reportCells } from "./reports";

const order = (id: string, margen: string, extra: Partial<ReportOrder> = {}): ReportOrder => ({
  id,
  margen_order_id: margen,
  factory_order_id: null,
  order_status: "received",
  production_status: null,
  organization_id: null,
  organization_name: null,
  organization: null,
  factory_id: null,
  factory: null,
  estimated_ship_date: null,
  actual_ship_date: null,
  shipping_method: null,
  tracking_number: null,
  archived_at: null,
  created_at: "2026-11-02T10:00:00",
  pieces: 0,
  hi_vis: false,
  heavyweight: false,
  order_has_contact_email: null,
  lines: [],
  ...extra,
});
const items: Item[] = [
  { id: "i1", item_code: "WMN-RACERBACK", name: "Women's Racerback", created_at: "", order_count: 0, pieces: 0, item_order_count: null, item_pieces: null, price_group_id: null, catalog_item_id: "c1", gender: "women", catalog: null },
  { id: "i2", item_code: "MEN-TANK", name: "Men's Tank", created_at: "", order_count: 0, pieces: 0, item_order_count: null, item_pieces: null, price_group_id: null, catalog_item_id: "c2", gender: "men", catalog: null },
];
const lines: OrderLine[] = [
  { id: "l1", order_id: "1", item_id: "i1", size: "XL", quantity: 3, custom_name: null },
  { id: "l2", order_id: "1", item_id: "i1", size: "S", quantity: 2, custom_name: "KEALOHA" },
  { id: "l3", order_id: "1", item_id: "i2", size: "M", quantity: 5, custom_name: null },
];
// As the database sends them for a report: newest first, each with its lines and pieces.
const orders: ReportOrder[] = [
  order("1", "2026_1_OUTRIGGER", {
    factory_order_id: "RKU1",
    production_status: "sewing",
    factory_id: "f1",
    factory: { id: "f1", name: "Rokau" },
    estimated_ship_date: "2026-12-01",
    tracking_number: "1Z999",
    pieces: 10,
    lines: lines.map((l) => ({ size: l.size, quantity: l.quantity, custom_name: l.custom_name, item: items.find((i) => i.id === l.item_id)! })),
  }),
  order("2", "2026_2_PUFF"),
];

describe("order lines", () => {
  it("sorts by item name, then size in size order", () => {
    expect(orderLinesOf(lines, items, "1").map((l) => `${l.item.name} ${l.size}`)).toEqual([
      "Men's Tank M",
      "Women's Racerback S",
      "Women's Racerback XL",
    ]);
  });

  it("accepts only whole quantities of 1 or more", () => {
    expect(parseQuantity("4")).toBe(4);
    expect(parseQuantity("0")).toBeNull();
    expect(parseQuantity("2.5")).toBeNull();
    expect(parseQuantity("")).toBeNull();
  });
});

describe("dayStart", () => {
  it("starts the day, or the next one, on the local calendar", () => {
    expect(dayStart("2026-11-02")).toBe(new Date("2026-11-02T00:00:00").toISOString());
    expect(dayStart("2026-11-30", 1)).toBe(new Date("2026-12-01T00:00:00").toISOString());
  });
});

describe("reports", () => {
  const [orderReport, detailReport] = REPORTS;

  it("matches every order when no filter is chosen", () => {
    expect(orderReport.match({})).toEqual({});
    expect(detailReport.match({ order: "  " })).toEqual({});
  });

  it("asks for orders without a production status, organization or factory with not started and none", () => {
    expect(orderReport.match({ production_status: "not_started", organization_id: "none", factory_id: "none" })).toEqual({
      production_status: null,
      organization_id: null,
      factory_id: null,
    });
    expect(orderReport.match({ production_status: "sewing", factory_id: "f1", order_status: "received" })).toEqual({
      production_status: "sewing",
      factory_id: "f1",
      order_status: "received",
    });
  });

  it("includes both days of the date range", () => {
    expect(orderReport.match({ from: "2026-11-02", to: "2026-11-02" })).toEqual({
      added_from: dayStart("2026-11-02"),
      added_before: dayStart("2026-11-02", 1),
    });
  });

  it("finds orders by part of either ID", () => {
    expect(detailReport.match({ order: " rku " })).toEqual({ order_id_contains: "rku" });
  });

  it("puts the factory and pieces in the order report", () => {
    const [first, second] = reportCells(orderReport, orders);
    expect(first.slice(0, 2)).toEqual(["2026_1_OUTRIGGER", "RKU1"]);
    expect(first[3]).toBe("Rokau");
    expect(second[3]).toBe("");
    expect(first.slice(6, 10)).toEqual([new Date("2026-12-01T00:00:00"), "", "", "1Z999"]);
    expect(first[10]).toBe(10);
  });

  it("gives one detail row per line, by item then size, with its custom name, and one for an order without items", () => {
    const rows = reportCells(detailReport, orders);
    expect(rows.map((r) => [r[0], r[12], r[13], r[14], r[15]])).toEqual([
      ["2026_1_OUTRIGGER", "Men's Tank", "M", 5, ""],
      ["2026_1_OUTRIGGER", "Women's Racerback", "S", 2, "KEALOHA"],
      ["2026_1_OUTRIGGER", "Women's Racerback", "XL", 3, ""],
      ["2026_2_PUFF", "", "", "", ""],
    ]);
  });
});
