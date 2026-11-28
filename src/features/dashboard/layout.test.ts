import { arrange, change, isUsual, moveBy, moveTo, reorder, setTiles, step } from "./layout";

const sections = [
  { id: "welcome", label: "Welcome back", half: true },
  { id: "quote", label: "Quote of the day", half: true },
  { id: "tasks", label: "Upcoming tasks" },
  { id: "notes", label: "Notes" },
];
const counts = { id: "counts", label: "Counts", tiles: ["orders", "leads"], tileChoices: ["orders", "leads", "users", "factories"] };
const ids = (blocks: { id: string }[]) => blocks.map((b) => b.id);
const block = (id: string, half = false, hidden = false) => ({ id, half, hidden });

describe("Dashboard layout", () => {
  it("is the usual one when nothing is saved, with each section's usual width", () => {
    expect(arrange(null, sections)).toEqual([block("welcome", true), block("quote", true), block("tasks"), block("notes")]);
    expect(isUsual(arrange(null, sections), sections)).toBe(true);
  });

  it("keeps the saved order and settings, and drops unknown and repeated sections", () => {
    const saved = [
      { id: "notes", half: true },
      { id: "gone" },
      { id: "notes" },
      { id: "welcome", hidden: true, half: false },
      "junk",
      { id: 3 },
      { id: "quote" },
      { id: "tasks" },
    ];
    expect(arrange(saved, sections)).toEqual([block("notes", true), block("welcome", false, true), block("quote", true), block("tasks")]);
  });

  it("puts sections the saved layout doesn't know yet where they usually are", () => {
    // Saved before the quote had its own section, and before Notes existed.
    expect(ids(arrange([{ id: "tasks" }, { id: "welcome" }], sections))).toEqual(["tasks", "welcome", "quote", "notes"]);
    expect(ids(arrange([{ id: "notes" }], sections))).toEqual(["welcome", "quote", "tasks", "notes"]);
  });

  it("ignores a saved layout that isn't a list", () => {
    expect(ids(arrange({ id: "notes" }, sections))).toEqual(["welcome", "quote", "tasks", "notes"]);
  });

  it("moves a section by dragging it onto another, or one place with the arrows", () => {
    const blocks = arrange(null, sections);
    expect(ids(moveTo(blocks, "notes", "welcome"))).toEqual(["notes", "welcome", "quote", "tasks"]);
    expect(ids(moveTo(blocks, "welcome", "notes"))).toEqual(["quote", "tasks", "notes", "welcome"]);
    expect(ids(moveBy(blocks, "tasks", -1))).toEqual(["welcome", "tasks", "quote", "notes"]);
    expect(moveBy(blocks, "welcome", -1)).toBe(blocks);
    expect(moveBy(blocks, "notes", 1)).toBe(blocks);
  });

  it("hides sections and changes their width, either way", () => {
    const blocks = change(change(change(arrange(null, sections), "notes", "half", true), "tasks", "hidden", true), "quote", "half", false);
    expect(blocks).toEqual([block("welcome", true), block("quote"), block("tasks", false, true), block("notes", true)]);
    expect(isUsual(blocks, sections)).toBe(false);
    const undone = change(change(change(blocks, "notes", "half", false), "tasks", "hidden", false), "quote", "half", true);
    expect(isUsual(undone, sections)).toBe(true);
  });

  it("keeps the blocks a section shows: the usual ones, or the saved ones it still offers", () => {
    expect(arrange(null, [counts])).toEqual([{ id: "counts", hidden: false, half: false, tiles: ["orders", "leads"] }]);
    const saved = [{ id: "counts", tiles: ["users", "gone", "orders", "users", 4] }];
    expect(arrange(saved, [counts])[0].tiles).toEqual(["users", "orders"]);
    expect(arrange([{ id: "counts", tiles: [] }], [counts])[0].tiles).toEqual([]);
    // Sections without blocks don't get any.
    expect(arrange([{ id: "notes", tiles: ["orders"] }], sections).find((b) => b.id === "notes")).not.toHaveProperty("tiles");
  });

  it("moves, adds and removes blocks, and knows when they're back to the usual ones", () => {
    const blocks = arrange(null, [counts]);
    const moved = setTiles(blocks, "counts", (tiles) => step(tiles, (t) => t, "leads", -1));
    expect(moved[0].tiles).toEqual(["leads", "orders"]);
    expect(isUsual(moved, [counts])).toBe(false);
    const changed = setTiles(moved, "counts", (tiles) => [...tiles.filter((t) => t !== "orders"), "users"]);
    expect(changed[0].tiles).toEqual(["leads", "users"]);
    expect(reorder(["a", "b", "c"], (t) => t, "c", "a")).toEqual(["c", "a", "b"]);
    expect(isUsual(setTiles(changed, "counts", () => ["orders", "leads"]), [counts])).toBe(true);
  });
});
