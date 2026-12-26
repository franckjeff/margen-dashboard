import { auditValue } from "./OrderHistory";

describe("auditValue", () => {
  it("shows status labels, Not started and None", () => {
    expect(auditValue("order_status", "in_production")).toBe("In production");
    // Statuses that no longer exist keep their old names in older changes.
    expect(auditValue("order_status", "on_hold")).toBe("On hold");
    expect(auditValue("order_status", "done")).toBe("Done");
    expect(auditValue("order_status", "factory_accepted")).toBe("Accepted");
    expect(auditValue("order_status", "accepted")).toBe("Ready for prod");
    expect(auditValue("production_status", null)).toBe("Not started");
    expect(auditValue("production_status", "in_printing_queue")).toBe("In printing queue");
    expect(auditValue("factory_order_id", null)).toBe("None");
    expect(auditValue("margen_order_id", "2026_1_X")).toBe("2026_1_X");
  });

  it("shows an order's amounts in their currency", () => {
    expect(auditValue("price", 1200)).toBe("$1,200.00");
    expect(auditValue("shipping_cost", 300, "HKD")).toBe("HK$300.00");
    expect(auditValue("currency", "HKD")).toBe("HKD");
    expect(auditValue("discount_percent", 12.5)).toBe("12.5%");
    expect(auditValue("discount_amount", 150, "HKD")).toBe("HK$150.00");
    expect(auditValue("discount_amount", null)).toBe("None");
  });

  it("shows shipping dates as the same calendar day", () => {
    expect(auditValue("estimated_ship_date", "2026-12-01")).toBe(new Date(2026, 11, 1).toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" }));
    expect(auditValue("actual_ship_date", null)).toBe("None");
  });
});
