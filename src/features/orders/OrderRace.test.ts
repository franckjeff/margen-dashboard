import { neededByAndRaceRow } from "./OrderRace";

describe("Needed by and the race", () => {
  it("saves a linked event without a typed race", () => {
    expect(neededByAndRaceRow({ needed_by: "2027-03-01", race: "event-1", race_name: "Typed", race_date: "2027-01-01" })).toEqual({
      needed_by: "2027-03-01",
      event_id: "event-1",
      race_name: null,
      race_date: null,
    });
  });

  it("saves another race's name and date without an event", () => {
    expect(neededByAndRaceRow({ needed_by: "", race: "other", race_name: " Hong Kong Open ", race_date: "2027-03-14" })).toEqual({
      needed_by: null,
      event_id: null,
      race_name: "Hong Kong Open",
      race_date: "2027-03-14",
    });
  });

  it("clears the race when there's none", () => {
    expect(neededByAndRaceRow({ race: "" })).toEqual({ needed_by: null, event_id: null, race_name: null, race_date: null });
  });
});
