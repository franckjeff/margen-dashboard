import { countersFor } from "./Counts";

describe("Dashboard counts", () => {
  it("gives My tasks to everyone with tasks, open projects to everyone with Projects, and open bug reports to admins only", () => {
    expect(countersFor("admin").map((c) => c.label)).toEqual(["My tasks", "Open projects", "Organizations", "Athletes", "Users", "Open bugs & suggestions"]);
    for (const role of ["factory", "designer", "dealer"]) expect(countersFor(role).map((c) => c.label)).toEqual(["My tasks", "Open projects"]);
    // Marketing has the Athletes page too; Organizations is for admins only.
    expect(countersFor("marketing").map((c) => c.label)).toEqual(["My tasks", "Open projects", "Athletes"]);
    // Athletes don't have Projects.
    expect(countersFor("athlete").map((c) => c.label)).toEqual(["My tasks"]);
    expect(countersFor("club")).toEqual([]);
  });
});
