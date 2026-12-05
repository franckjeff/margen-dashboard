import { fromLocalInput, toLocalInput } from "./calls";

describe("call times", () => {
  it("go to and from a date-and-time input unchanged, in the user's time zone", () => {
    for (const value of ["2026-12-05T09:30", "2027-01-01T00:00", "2026-07-14T23:59"]) expect(toLocalInput(fromLocalInput(value))).toBe(value);
  });

  it("show a stored time as that moment in the user's time zone", () => {
    const stored = new Date(2026, 11, 5, 14, 5).toISOString();
    expect(toLocalInput(stored)).toBe("2026-12-05T14:05");
  });
});
