import type { Order } from "../../data/queries";
import { isReady, listWarnings, readinessOf } from "./readiness";

// An order with items and an organization whose default contact has an email, unless changed.
const order = (changes: Partial<Order> = {}) =>
  ({
    id: "o1",
    order_status: "received",
    organization_id: "org",
    factory_id: null,
    estimated_ship_date: "2026-12-01",
    pieces: 2,
    has_contact_email: true,
    ...changes,
  }) as Order;

const missing = (checks: ReturnType<typeof readinessOf>) => checks.filter((c) => !c.ok).map((c) => c.label);

describe("readinessOf", () => {
  it("is ready when the order has an organization and items, with no factory yet", () => {
    const checks = readinessOf(order());
    expect(missing(checks)).toEqual([]);
    expect(isReady(checks)).toBe(true);
  });

  it("lists what's needed", () => {
    const checks = readinessOf(order({ organization_id: null, pieces: 0, has_contact_email: false }));
    expect(missing(checks)).toEqual(["Organization", "Items"]);
    // No organization yet: its email isn't checked.
    expect(checks.map((c) => c.label)).not.toContain("Organization email");
    expect(isReady(checks)).toBe(false);
  });

  it("flags a missing shipping date without blocking", () => {
    const checks = readinessOf(order({ estimated_ship_date: null, factory_id: "f1" }));
    expect(missing(checks)).toEqual(["Estimated shipping date"]);
    expect(isReady(checks)).toBe(true);
  });

  it("blocks when the organization has no default contact with an email: the club would get no emails", () => {
    const checks = readinessOf(order({ has_contact_email: false }));
    expect(missing(checks)).toEqual(["Organization email"]);
    expect(isReady(checks)).toBe(false);
  });

  it("doesn't check the shipping date before a factory is assigned: the factory gives it", () => {
    const checks = readinessOf(order({ estimated_ship_date: null }));
    expect(checks.map((c) => c.label)).not.toContain("Estimated shipping date");
  });
});

describe("listWarnings", () => {
  const labels = (checks: ReturnType<typeof listWarnings>) => checks.map((c) => c.label);

  it("flags missing items and organization email, and the shipping date only once a factory is assigned", () => {
    expect(labels(listWarnings(order({ estimated_ship_date: null, pieces: 0, has_contact_email: false })))).toEqual(["Items", "Organization email"]);
    const assigned = listWarnings(order({ estimated_ship_date: null, factory_id: "f1", order_status: "in_production" }));
    expect(labels(assigned)).toEqual(["Estimated shipping date"]);
  });

  it("flags nothing when the order has what it needs", () => {
    expect(listWarnings(order())).toEqual([]);
  });

  it("flags only orders still under way", () => {
    const bare = { pieces: 0, has_contact_email: false };
    expect(labels(listWarnings(order({ ...bare, order_status: "in_production" })))).toEqual(["Items", "Organization email"]);
    expect(listWarnings(order({ ...bare, order_status: "shipped" }))).toEqual([]);
    expect(listWarnings(order({ ...bare, order_status: "cancelled" }))).toEqual([]);
    expect(listWarnings(order({ ...bare, archived_at: "2026-11-01T00:00:00Z" }))).toEqual([]);
  });
});
