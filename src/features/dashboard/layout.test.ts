import { arrange, change, dragTo, isUsual, moveTo } from "./layout";

const sections = [
  { id: "needs", label: "Needs you", half: true },
  { id: "quote", label: "Quote of the day", half: true },
  { id: "tasks", label: "Upcoming tasks" },
  { id: "notes", label: "Notes" },
];
const ids = (blocks: { id: string }[]) => blocks.map((b) => b.id);
const block = (id: string, half = false, hidden = false) => ({ id, half, hidden });

describe("Dashboard layout", () => {
  it("is the usual one when nothing is saved, with each section's usual width", () => {
    expect(arrange(null, sections)).toEqual([block("needs", true), block("quote", true), block("tasks"), block("notes")]);
    expect(isUsual(arrange(null, sections), sections)).toBe(true);
  });

  it("keeps the saved order and settings, and drops unknown and repeated sections", () => {
    const saved = [
      { id: "notes", half: true },
      { id: "gone" },
      { id: "notes" },
      { id: "needs", hidden: true, half: false },
      "junk",
      { id: 3 },
      { id: "quote" },
      { id: "tasks" },
    ];
    expect(arrange(saved, sections)).toEqual([block("notes", true), block("needs", false, true), block("quote", true), block("tasks")]);
  });

  it("puts sections the saved layout doesn't know yet where they usually are", () => {
    // Saved before the quote had its own section, and before Notes existed.
    expect(ids(arrange([{ id: "tasks" }, { id: "needs" }], sections))).toEqual(["tasks", "needs", "quote", "notes"]);
    expect(ids(arrange([{ id: "notes" }], sections))).toEqual(["needs", "quote", "tasks", "notes"]);
  });

  it("ignores a saved layout that isn't a list", () => {
    expect(ids(arrange({ id: "notes" }, sections))).toEqual(["needs", "quote", "tasks", "notes"]);
  });

  it("moves a section by dragging it onto another", () => {
    const blocks = arrange(null, sections);
    expect(ids(moveTo(blocks, "notes", "needs"))).toEqual(["notes", "needs", "quote", "tasks"]);
    expect(ids(moveTo(blocks, "needs", "notes"))).toEqual(["quote", "tasks", "notes", "needs"]);
  });

  it("hides sections and changes their width, either way", () => {
    const blocks = change(change(change(arrange(null, sections), "notes", "half", true), "tasks", "hidden", true), "quote", "half", false);
    expect(blocks).toEqual([block("needs", true), block("quote"), block("tasks", false, true), block("notes", true)]);
    expect(isUsual(blocks, sections)).toBe(false);
    const undone = change(change(change(blocks, "notes", "half", false), "tasks", "hidden", false), "quote", "half", true);
    expect(isUsual(undone, sections)).toBe(true);
  });

  it("starts afresh from a layout saved before the new design", () => {
    expect(ids(arrange([{ id: "notes" }, { id: "welcome" }], sections))).toEqual(["needs", "quote", "tasks", "notes"]);
  });

  it("takes the column of the section it's dragged onto", () => {
    const moved = dragTo(arrange(null, sections), "notes", "quote");
    expect(moved.map((b) => [b.id, b.half])).toEqual([["needs", true], ["notes", true], ["quote", true], ["tasks", false]]);
  });
});
