import { describe, expect, it } from "vitest";
import { planItemChanges } from "./itemChanges";

const line = (id: string, item_id: string, size: string, quantity: number, custom_name: string | null = null) => ({
  id,
  order_id: "o1",
  item_id,
  size,
  quantity,
  custom_name,
});

describe("planItemChanges", () => {
  const current = [line("a", "jersey", "M", 2), line("b", "jersey", "L", 1), line("c", "jersey", "M", 1, "KAI")];

  it("adds to the current items: the same line adds to its quantity, new ones are added", () => {
    const plan = planItemChanges(current, [
      { item_id: "jersey", size: "M", custom_name: null, quantity: 3 },
      { item_id: "shorts", size: "S", custom_name: null, quantity: 4 },
    ], "add");
    expect(plan.update).toEqual([{ id: "a", quantity: 5 }]);
    expect(plan.insert).toEqual([{ item_id: "shorts", size: "S", custom_name: null, quantity: 4 }]);
    expect(plan.remove).toEqual([]);
  });

  it("replaces the current items: kept lines change quantity, the rest are removed", () => {
    const plan = planItemChanges(current, [
      { item_id: "jersey", size: "M", custom_name: null, quantity: 3 },
      { item_id: "jersey", size: "L", custom_name: null, quantity: 1 },
      { item_id: "shorts", size: "S", custom_name: null, quantity: 4 },
    ], "replace");
    expect(plan.update).toEqual([{ id: "a", quantity: 3 }]);
    expect(plan.insert).toEqual([{ item_id: "shorts", size: "S", custom_name: null, quantity: 4 }]);
    expect(plan.remove).toEqual(["c"]);
  });

  it("adds up the same line given twice in the sheet", () => {
    const plan = planItemChanges([], [
      { item_id: "jersey", size: "M", custom_name: "KAI", quantity: 1 },
      { item_id: "jersey", size: "M", custom_name: "KAI", quantity: 2 },
    ], "replace");
    expect(plan.insert).toEqual([{ item_id: "jersey", size: "M", custom_name: "KAI", quantity: 3 }]);
  });
});
