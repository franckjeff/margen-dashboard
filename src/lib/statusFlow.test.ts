import { approvalStepOf, canArchive, canChangeFactory, canRemoveFactory, missingToShip, nextOrderStep, orderStatusChoices } from "./statusFlow";

const order = (order_status: string, archived_at: string | null = null) => ({ order_status, archived_at });
const next = (status: string, admin: boolean) => nextOrderStep(order(status), admin)?.label ?? null;

describe("orderStatusChoices", () => {
  it("gives admins one step either way, and Cancelled until it ships, the current status first", () => {
    expect(orderStatusChoices(order("new"), true)).toEqual(["new", "sent_to_factory", "cancelled"]);
    expect(orderStatusChoices(order("factory_accepted"), true)).toEqual(["factory_accepted", "sent_to_factory", "artwork_approved", "cancelled"]);
    expect(orderStatusChoices(order("shipped"), true)).toEqual(["shipped", "in_production"]);
    expect(orderStatusChoices(order("cancelled"), true)).toEqual(["cancelled"]);
  });

  it("gives a factory only its own steps", () => {
    expect(orderStatusChoices(order("sent_to_factory"), false)).toEqual(["sent_to_factory"]);
    expect(orderStatusChoices(order("factory_accepted"), false)).toEqual(["factory_accepted"]);
    expect(orderStatusChoices(order("artwork_approved"), false)).toEqual(["artwork_approved", "in_production"]);
    expect(orderStatusChoices(order("in_production"), false)).toEqual(["in_production", "artwork_approved", "shipped"]);
    expect(orderStatusChoices(order("shipped"), false)).toEqual(["shipped", "in_production"]);
  });
});

describe("nextOrderStep", () => {
  it("is every step for admins but the two that need a file approved", () => {
    expect(["new", "sent_to_factory", "factory_accepted", "artwork_approved", "in_production", "shipped", "cancelled"].map((s) => next(s, true))).toEqual([
      "Send to factory",
      null,
      null,
      "Start production",
      "Mark shipped",
      null,
      null,
    ]);
  });

  it("leaves a factory without one while MARGEN has the next step", () => {
    expect(["new", "sent_to_factory", "factory_accepted", "artwork_approved", "in_production", "shipped"].map((s) => next(s, false))).toEqual([
      null,
      null,
      null,
      "Start production",
      "Mark shipped",
      null,
    ]);
  });

  it("is nothing once archived", () => {
    expect(nextOrderStep(order("in_production", "2026-12-01"), true)).toBeNull();
  });
});

describe("approvalStepOf", () => {
  it("is the job sheet or PI, then the artwork", () => {
    expect(["new", "sent_to_factory", "factory_accepted", "artwork_approved", "cancelled"].map((s) => approvalStepOf(order(s)))).toEqual([null, "document", "artwork", null, null]);
    expect(approvalStepOf(order("sent_to_factory", "2026-12-01"))).toBeNull();
  });
});

describe("factory changes", () => {
  it("are allowed from when it's sent to a factory until it ships", () => {
    expect(["new", "sent_to_factory", "in_production", "shipped", "cancelled"].map((s) => canChangeFactory(order(s)))).toEqual([false, true, true, false, false]);
  });

  it("can't take the factory off once the artwork is approved", () => {
    expect(canRemoveFactory(order("factory_accepted"))).toBe(true);
    expect(canRemoveFactory(order("artwork_approved"))).toBe(false);
  });
});

describe("archived orders", () => {
  it("can only be archived once shipped, and keep their status and factory until unarchived", () => {
    expect(canArchive(order("shipped"))).toBe(true);
    expect(canArchive(order("in_production"))).toBe(false);
    const archived = order("shipped", "2026-11-24T00:00:00Z");
    expect(orderStatusChoices(archived, true)).toEqual(["shipped"]);
    expect(canChangeFactory(archived)).toBe(false);
  });
});

describe("shipping", () => {
  it("needs the shipping method and the tracker, not blank", () => {
    expect(missingToShip({ shipping_method: null, tracking_number: null })).toEqual(["the shipping method", "the tracker"]);
    expect(missingToShip({ shipping_method: "DHL Express", tracking_number: "  " })).toEqual(["the tracker"]);
    expect(missingToShip({ shipping_method: "DHL Express", tracking_number: "1Z999" })).toEqual([]);
  });
});
