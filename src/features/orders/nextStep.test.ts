import type { Order } from "../../data/queries";
import { nextOrderStep } from "./OrdersPage";

const order = (o: Partial<Order>) => ({ order_status: "received", production_status: null, archived_at: null, ...o }) as Order;
const label = (o: Partial<Order>, admin = true) => nextOrderStep(order(o), admin)?.label ?? null;

describe("an order's next step", () => {
  it("is accepting, then starting production, for admins", () => {
    expect(label({ order_status: "received" })).toBe("Mark ready for prod");
    expect(label({ order_status: "accepted" })).toBe("Start production");
    expect(label({ order_status: "received" }, false)).toBeNull();
  });

  it("is the next production step, up to Mark shipped, for admins and factories", () => {
    expect(label({ order_status: "in_production", production_status: null }, false)).toBe("Move to Received");
    expect(label({ order_status: "in_production", production_status: "sewing" })).toBe("Move to Trimming");
    expect(label({ order_status: "in_production", production_status: "trimming" }, false)).toBe("Mark shipped");
  });

  it("is nothing once shipped, cancelled or archived", () => {
    expect(label({ order_status: "shipped", production_status: "shipped" })).toBeNull();
    expect(label({ order_status: "cancelled" })).toBeNull();
    expect(label({ order_status: "received", archived_at: "2026-12-01" })).toBeNull();
  });
});
