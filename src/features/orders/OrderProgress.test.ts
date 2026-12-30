import { describe, expect, it } from "vitest";
import type { Order } from "../../data/queries";
import type { Approvals } from "./OrderApprovals";
import { fileKind } from "./OrderFiles";
import { sentenceOf } from "./OrderHistory";
import { daysAway } from "../../components/StepLine";
import { stepsOf } from "./OrderProgress";
import { shippingRow } from "./orderParts";

const order = (o: Partial<Order>) => ({ order_status: "factory_accepted", created_at: "2026-12-28T10:00:00Z", estimated_ship_date: null, actual_ship_date: null, addon_ids: [], pieces: 0, ...o }) as unknown as Order;
const file = (id: string, added_at = "2026-12-29T09:00:00Z") => ({ item_id: id, name: `${id}.pdf`, added_at });
const approvals = (o: { document?: string[]; artwork?: string[]; documentOk?: boolean; artworkOk?: boolean } = {}): Approvals => {
  const part = (files: string[] = [], ok = false) => ({ files: files.map((f) => file(f)), approved: ok ? { files: [{ item_id: files[0], name: files[0] }], at: "2026-12-29T10:00:00Z", by: "Ana" } : null });
  return { document_name: "job_sheet", document: part(o.document, o.documentOk), artwork: part(o.artwork, o.artworkOk) };
};
const states = (steps: ReturnType<typeof stepsOf>) => steps.map((s) => s.state).join(" ");
const note = (steps: ReturnType<typeof stepsOf>, key: string) => steps.find((s) => s.key === key)?.note;

describe("an order's steps", () => {
  it("highlights what an Accepted order waits for: its artwork", () => {
    const steps = stepsOf(order({}), "admin", approvals({ document: ["a"], documentOk: true }));
    expect(states(steps)).toBe("done done done current later later");
    expect(note(steps, "factory_accepted")).toMatch(/^Job sheet approved by Ana, /);
    expect(note(steps, "artwork_approved")).toBe("Waiting for the factory");
  });

  it("says who has to act on a file, for MARGEN and for the factory", () => {
    const waiting = approvals({ document: ["a"] });
    const sent = order({ order_status: "sent_to_factory" });
    expect(note(stepsOf(sent, "admin", waiting), "factory_accepted")).toBe("Job sheet to approve");
    expect(note(stepsOf(sent, "factory", waiting), "factory_accepted")).toBe("Waiting for MARGEN's approval");
    expect(note(stepsOf(sent, "factory", approvals()), "factory_accepted")).toBe("Add your job sheet");
  });

  it("warns of a file added after the approval", () => {
    const state = approvals({ artwork: ["a"], artworkOk: true });
    state.artwork.files.push(file("late", "2026-12-30T10:00:00Z"));
    const step = stepsOf(order({ order_status: "in_production" }), "admin", state).find((s) => s.key === "artwork_approved");
    expect(step?.warn).toBe("1 new file isn't approved");
  });

  it("keeps In production highlighted from the artwork's approval until it ships", () => {
    expect(states(stepsOf(order({ order_status: "artwork_approved" }), "factory"))).toBe("done done done done current later");
    expect(states(stepsOf(order({ order_status: "in_production" }), "factory"))).toBe("done done done done current later");
    expect(states(stepsOf(order({ order_status: "shipped", actual_ship_date: "2027-01-10" }), "factory"))).toBe("done done done done done done");
  });

  it("shows a club its three steps, and nothing of the factory's", () => {
    const steps = stepsOf(order({}), "club");
    expect(steps.map((s) => s.label)).toEqual(["Received", "In production", "Shipped"]);
    expect(states(steps)).toBe("done current later");
    expect(states(stepsOf(order({ order_status: "new" }), "club"))).toBe("current later later");
    expect(states(stepsOf(order({ order_status: "shipped" }), "club"))).toBe("done done done");
  });
});

it("counts the days to when an order is needed", () => {
  expect(daysAway("2027-01-23", "2026-12-30")).toBe("In 24 days");
  expect(daysAway("2026-12-31", "2026-12-30")).toBe("Tomorrow");
  expect(daysAway("2026-12-30", "2026-12-30")).toBe("Today");
  expect(daysAway("2026-12-29", "2026-12-30")).toBe("1 day ago");
});

it("names a file's kind from its name", () => {
  expect(fileKind("Design V1.ai")).toBe("AI");
  expect(fileKind("Items.XLSX")).toBe("XLSX");
  expect(fileKind("README")).toBe("FILE");
});

it("saves only the shipping fields that were shown", () => {
  expect(shippingRow({ estimated_ship_date: "2027-01-05" })).toEqual({ estimated_ship_date: "2027-01-05" });
  expect(shippingRow({ estimated_ship_date: "", tracking_number: "1Z" })).toEqual({ estimated_ship_date: null, tracking_number: "1Z" });
});

describe("the history's sentences", () => {
  const said = (changes: Record<string, { from?: unknown; to?: unknown }>) => sentenceOf({ action: "updated", changes });
  it("tells the common changes, and leaves the rest to list", () => {
    expect(said({ order_status: { from: "new", to: "sent_to_factory" }, factory: { from: null, to: "Red Knot" } }).text).toBe("sent it to Red Knot");
    expect(said({ order_status: { from: "in_production", to: "artwork_approved" } }).text).toBe("moved it back to Artwork approved");
    // The file's name stays listed: only the status goes without saying.
    expect(said({ order_status: { from: "factory_accepted", to: "artwork_approved" }, artwork_approved: { from: null, to: "Front.pdf" } })).toEqual({ text: "approved the artwork", told: ["order_status"] });
    expect(said({ needed_by: { from: null, to: "2027-01-23" } })).toEqual({ text: "changed the order", told: [] });
  });
  it("lists a status that no longer exists as it was", () => {
    expect(said({ order_status: { from: "received", to: "done" } })).toEqual({ text: "changed the order", told: [] });
  });
});
