import { render, screen } from "@testing-library/react";
import type { AthleteEvent } from "../../data/queries";
import { AthleteHistory, historyValue } from "./AthleteHistory";

let events: AthleteEvent[] = [];
vi.mock("../../data/queries", async (original) => ({
  ...(await original<typeof import("../../data/queries")>()),
  useAthleteHistory: () => ({ data: events, isPending: false }),
}));

describe("Athlete history", () => {
  it("reads values the way the athlete page shows them", () => {
    expect(historyValue("clubs", ["Hulakai", "OPT"])).toBe("Hulakai, OPT");
    expect(historyValue("sponsors", [])).toBe("None");
    expect(historyValue("status", "former")).toBe("Former");
    expect(historyValue("phone", null)).toBe("None");
  });

  it("lists each change with who made it, newest first", () => {
    events = [
      {
        id: "e2",
        athlete_id: "a1",
        action: "updated",
        changed_at: "2026-11-30T10:00:00Z",
        changed_by_name: "Franck Tetard",
        author: null,
        changes: { status: { from: "active", to: "former" }, sponsors: { from: ["Naish"], to: ["Naish", "Red Bull"] } },
      },
      { id: "e1", athlete_id: "a1", action: "created", changed_at: "2026-11-01T10:00:00Z", changed_by_name: null, author: null, changes: { first_name: { to: "Kai" } } },
    ];
    render(<AthleteHistory athleteId="a1" />);
    expect(screen.getByText("Changed")).toBeInTheDocument();
    expect(screen.getByText("Franck Tetard")).toBeInTheDocument();
    expect(screen.getByText("Active")).toBeInTheDocument();
    expect(screen.getByText("Former")).toBeInTheDocument();
    expect(screen.getByText("Naish, Red Bull")).toBeInTheDocument();
    expect(screen.getByText("Added")).toBeInTheDocument();
    expect(screen.getByText("System")).toBeInTheDocument();
  });

  it("says when the photo was added, replaced and removed", () => {
    const photo = (id: string, from: boolean, to: boolean): AthleteEvent => ({
      id, athlete_id: "a1", action: "updated", changed_at: "2026-12-22T10:00:00Z", changed_by_name: "Kai", author: null, changes: { photo: { from, to } },
    });
    events = [photo("3", true, false), photo("2", true, true), photo("1", false, true)];
    render(<AthleteHistory athleteId="a1" />);
    for (const text of ["Photo removed", "Photo replaced", "Photo added"]) expect(screen.getByText(text)).toBeInTheDocument();
  });
});
