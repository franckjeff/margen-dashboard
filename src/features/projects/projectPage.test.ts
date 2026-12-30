import { projectSentence } from "./projectSentence";
import { projectProgress } from "./projects";

describe("a project's page", () => {
  it("counts what's done, started and late, and finds the task due next", () => {
    const task = (title: string, status: string, due_date: string | null) => ({ title, status, due_date });
    const p = projectProgress(
      [task("a", "done", "2026-12-01"), task("b", "in_progress", "2026-12-28"), task("c", "todo", "2027-01-15"), task("d", "todo", "2027-01-08"), task("e", "todo", null)],
      "2026-12-30",
    );
    expect(p).toMatchObject({ done: 1, started: 1, late: 1, next: { title: "d" } });
    // Due today isn't late.
    expect(projectProgress([task("t", "todo", "2026-12-30")], "2026-12-30")).toMatchObject({ late: 0, next: { title: "t" } });
  });

  it("tells its history as sentences", () => {
    const said = (changes: Record<string, { from?: unknown; to?: unknown }>, action = "updated") => projectSentence({ action, changes });
    expect(said({}, "created")).toBe("started the project");
    expect(said({ task: { to: "Book the van" } })).toBe("added the task Book the van");
    expect(said({ task: { from: "Book the van" } })).toBe("removed the task Book the van");
    expect(said({ delegate: { to: "Rich" } })).toBe("added Rich as a Delegate Admin");
    expect(said({ owner: { from: "Franck", to: "Candace" }, status: { from: "active", to: "done" } })).toBe("gave it to Candace and marked it done");
    expect(said({ admins_only: { from: false, to: true } })).toBe("made it Admins only");
    expect(said({ name: { from: "A", to: "B" } })).toBe("changed the project");
  });
});
