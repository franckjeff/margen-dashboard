import { arrange, arrangeTiles, change, isUsual, moveBy, moveTile, moveTo, setTiles } from "./layout";

const sections = [
  { id: "welcome", label: "Welcome back", half: true },
  { id: "quote", label: "Quote of the day", half: true },
  { id: "tasks", label: "Upcoming tasks" },
  { id: "notes", label: "Notes" },
];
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

  it("keeps each counter's own place, and whether it was removed; new counters go where they usually are", () => {
    const all = ["tasks", "projects", "athletes", "users"];
    expect(arrangeTiles(undefined, all)).toEqual(all.map((id) => ({ id, removed: false })));
    // Saved before Athletes existed: Users first, Projects removed, an old counter that's gone.
    const tiles = arrangeTiles(["users", "!projects", "tasks", "gone"], all);
    expect(tiles).toEqual([
      { id: "users", removed: false },
      { id: "projects", removed: true },
      { id: "tasks", removed: false },
      // Usually after Tasks and Projects, so after the later of them.
      { id: "athletes", removed: false },
    ]);
    expect(moveTile(tiles, "tasks", "users").map((t) => t.id)).toEqual(["tasks", "users", "projects", "athletes"]);
  });

  it("saves a section's counters only when they differ from the usual", () => {
    const all = ["tasks", "projects"];
    const blocks = arrange(null, sections);
    const moved = setTiles(blocks, "tasks", [{ id: "projects", removed: false }, { id: "tasks", removed: true }], all);
    expect(moved.find((b) => b.id === "tasks")?.tiles).toEqual(["projects", "!tasks"]);
    expect(isUsual(moved, sections)).toBe(false);
    const back = setTiles(moved, "tasks", arrangeTiles(undefined, all), all);
    expect(back.find((b) => b.id === "tasks")?.tiles).toBeUndefined();
    expect(isUsual(back, sections)).toBe(true);
    expect(arrange([{ id: "tasks", tiles: ["projects"] }], sections).find((b) => b.id === "tasks")?.tiles).toEqual(["projects"]);
  });
});
