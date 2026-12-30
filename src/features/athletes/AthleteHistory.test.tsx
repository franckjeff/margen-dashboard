import { render, screen } from "@testing-library/react";
import type { AthleteEvent } from "../../data/queries";
import { AthleteHistory, athleteSentence, historyValue } from "./AthleteHistory";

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
    expect(screen.getByText(/changed the athlete's details/)).toBeInTheDocument();
    expect(screen.getByText("Franck Tetard")).toBeInTheDocument();
    expect(screen.getByText("Active")).toBeInTheDocument();
    expect(screen.getByText("Former")).toBeInTheDocument();
    expect(screen.getByText("Naish, Red Bull")).toBeInTheDocument();
    expect(screen.getByText(/added the athlete/)).toBeInTheDocument();
    expect(screen.getByText("System")).toBeInTheDocument();
  });

  it("says when the photo was added, replaced and removed", () => {
    const photo = (id: string, from: boolean, to: boolean): AthleteEvent => ({
      id, athlete_id: "a1", action: "updated", changed_at: "2026-12-22T10:00:00Z", changed_by_name: "Kai", author: null, changes: { photo: { from, to } },
    });
    events = [photo("3", true, false), photo("2", true, true), photo("1", false, true)];
    render(<AthleteHistory athleteId="a1" />);
    for (const text of ["removed the photo", "replaced the photo", "added a photo"]) expect(screen.getByText(new RegExp(text))).toBeInTheDocument();
  });

  it("tells one short change in the sentence", () => {
    const said = (changes: AthleteEvent["changes"]) => athleteSentence({ action: "updated", changes }).text;
    expect(said({ top_size: { from: "M", to: "L" } })).toBe("changed the top size from M to L");
    expect(said({ jersey_name: { from: null, to: "KAI" } })).toBe("set the name on jersey to KAI");
    expect(said({ phone: { from: "+1 808", to: null } })).toBe("removed the phone, +1 808");
    expect(said({ event: { to: "Molokai Hoe" } })).toBe("added the event Molokai Hoe");
    expect(said({ event: { from: "Molokai Hoe" } })).toBe("removed the event Molokai Hoe");
    expect(athleteSentence({ action: "updated", changes: { event: { from: "Molokai Hoe", deleted: true } } }).text).toBe("deleted the event Molokai Hoe");
    // Too long for a sentence: listed under it instead.
    expect(athleteSentence({ action: "updated", changes: { sponsors: { from: [], to: ["A".repeat(90)] } } })).toEqual({ text: "changed the sponsors", told: false });
  });
});
