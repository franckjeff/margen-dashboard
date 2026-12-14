import { byDueDate } from "./projects";

describe("Projects list order", () => {
  it("puts the soonest due first, and those with no due date last, each by name", () => {
    const projects = [
      { name: "Later", due_date: "2027-03-01" },
      { name: "No date B", due_date: null },
      { name: "Soonest", due_date: "2027-01-10" },
      { name: "No date A", due_date: null },
      { name: "Also soonest", due_date: "2027-01-10" },
    ];
    expect(byDueDate(projects).map((p) => p.name)).toEqual(["Also soonest", "Soonest", "Later", "No date A", "No date B"]);
  });
});
