import type { Task } from "../../data/queries";
import type { Approvals } from "../orders/OrderApprovals";
import { orderNeed, taskNeeds, type DashboardOrder } from "./needs";

const order = (order_status: string, more = {}) =>
  ({ order_status, organization_id: "g", pieces: 3, has_contact_email: true, factory_id: null, estimated_ship_date: null, needed_by: null, ...more }) as unknown as DashboardOrder;
const files = (step: "document" | "artwork", n: number, document_name: string | null = null) =>
  ({ document_name, document: { files: [], approved: null }, artwork: { files: [], approved: null }, [step]: { files: Array(n).fill({}), approved: null } }) as unknown as Approvals;
const delivered = { delivery_name: "Ann", delivery_phone: "1", delivery_address_line1: "1 St", delivery_city: "Hilo", delivery_country: "USA" };

describe("what an order needs", () => {
  it("is MARGEN's approval once the factory added a file, and the factory's file until then", () => {
    expect(orderNeed(order("factory_accepted"), "admin", files("artwork", 2))).toEqual({ text: "Artwork to approve", action: "Review" });
    expect(orderNeed(order("factory_accepted"), "factory", files("artwork", 2))).toBe("waiting");
    expect(orderNeed(order("factory_accepted"), "admin", files("artwork", 0))).toBe("waiting");
    expect(orderNeed(order("factory_accepted"), "factory", files("artwork", 0))?.valueOf()).toMatchObject({ text: "Add your artwork" });
    expect(orderNeed(order("sent_to_factory"), "admin", files("document", 1, "job_sheet"))).toMatchObject({ text: "Job sheet to approve" });
    expect(orderNeed(order("sent_to_factory"), "admin", files("document", 1, "pi"))).toMatchObject({ text: "PI to approve" });
  });

  it("is to be completed, then sent, while it's New", () => {
    expect(orderNeed(order("new"), "admin")).toMatchObject({ action: "Complete it" });
    expect(orderNeed(order("new", delivered), "admin")).toMatchObject({ action: "Choose a factory" });
  });

  it("is the factory's while it's made, and everyone's once its shipping date has passed", () => {
    expect(orderNeed(order("artwork_approved"), "factory")).toMatchObject({ text: "Ready for you to start production" });
    expect(orderNeed(order("artwork_approved"), "admin")).toBe("waiting");
    expect(orderNeed(order("in_production"), "factory")).toMatchObject({ text: "Add its estimated shipping date" });
    expect(orderNeed(order("in_production"), "admin")).toBeNull();
    const dated = order("in_production", { estimated_ship_date: "2027-01-05" });
    expect(orderNeed(dated, "admin", null, "2027-01-05")).toBeNull();
    expect(orderNeed(dated, "admin", null, "2027-01-06")).toMatchObject({ text: expect.stringContaining("Should have shipped") });
  });
});

describe("a person's tasks", () => {
  const task = (id: string, due_date: string | null, more = {}) => ({ id, due_date, status: "todo", assignee_id: "me", design: null, ...more }) as unknown as Task;
  it("are each in one group: to review, sent back, late, soon or later", () => {
    const needs = taskNeeds(
      [
        task("late", "2027-01-01"),
        task("today", "2027-01-10"),
        task("later", "2027-03-01"),
        task("undated", null),
        task("review", "2027-01-01", { design: { state: "in_review", designer_id: "rich" } }),
        task("back", "2027-01-01", { design: { state: "changes_requested", designer_id: "me" } }),
        task("done", "2027-01-01", { status: "done" }),
        task("other", "2027-01-01", { assignee_id: "ann" }),
      ],
      "me",
      "2027-01-10",
    );
    expect(Object.fromEntries(Object.entries(needs).map(([k, list]) => [k, list.map((t) => t.id)]))).toEqual({
      review: ["review"],
      changes: ["back"],
      late: ["late"],
      soon: ["today"],
      others: ["later", "undated"],
    });
  });
});
