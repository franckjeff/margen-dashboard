import { coveredSlots, duration, mergeSpans, overlap, slotStart, slotsToSpans, timesThatWork, weekStart, withoutSpans } from "./availability";

const at = (day: number, hour: number, minute = 0) => new Date(2026, 10, day, hour, minute).getTime();
const span = (day: number, from: number, to: number) => ({ start: at(day, from), end: at(day, to) });

describe("Weeks on the Availability grid", () => {
  it("start on Monday", () => {
    expect(weekStart(0, new Date(2026, 10, 28, 15))).toEqual(new Date(2026, 10, 23)); // a Saturday
    expect(weekStart(0, new Date(2026, 10, 29, 23))).toEqual(new Date(2026, 10, 23)); // a Sunday
    expect(weekStart(0, new Date(2026, 10, 30, 0, 5))).toEqual(new Date(2026, 10, 30)); // a Monday
    expect(weekStart(1, new Date(2026, 10, 28))).toEqual(new Date(2026, 10, 30));
  });

  it("are cut into half hours from 7 AM", () => {
    expect(slotStart(new Date(2026, 10, 30), 0)).toBe(at(30, 7));
    expect(slotStart(new Date(2026, 10, 30), 27)).toBe(at(30, 20, 30));
  });
});

describe("Free times", () => {
  it("join when they overlap or touch", () => {
    expect(mergeSpans([span(30, 13, 14), span(30, 9, 10), span(30, 10, 11), { start: at(30, 10), end: at(30, 10, 30) }])).toEqual([span(30, 9, 11), span(30, 13, 14)]);
  });

  it("turn chosen half hours into spans", () => {
    expect(slotsToSpans([at(30, 9, 30), at(30, 9), at(30, 11)])).toEqual([span(30, 9, 10), { start: at(30, 11), end: at(30, 11, 30) }]);
  });

  it("fill the half hours they cover completely", () => {
    const slots = [at(30, 9), at(30, 9, 30), at(30, 10)];
    expect(coveredSlots([{ start: at(30, 9), end: at(30, 10, 15) }], slots)).toEqual(new Set([at(30, 9), at(30, 9, 30)]));
  });
});

describe("Times that work for two people", () => {
  it("are the times both are free", () => {
    expect(overlap([span(30, 9, 12), span(30, 14, 18)], [span(30, 11, 15)])).toEqual([span(30, 11, 12), span(30, 14, 15)]);
  });

  it("start from now, and last at least half an hour", () => {
    const mine = [span(30, 9, 12), span(30, 14, 18)];
    const theirs = [span(30, 9, 12), { start: at(30, 14), end: at(30, 14, 20) }];
    expect(timesThatWork(mine, theirs, at(30, 10))).toEqual([span(30, 10, 12)]);
  });

  it("show how long they last", () => {
    expect(duration({ start: at(30, 9), end: at(30, 10, 30) })).toBe("1 h 30");
    expect(duration(span(30, 9, 11))).toBe("2 h");
    expect(duration({ start: at(30, 9), end: at(30, 9, 45) })).toBe("45 min");
  });
});

describe("Meetings", () => {
  it("take their time out of the times that work", () => {
    const busy = [{ start: at(30, 10), end: at(30, 10, 30) }];
    expect(withoutSpans([span(30, 9, 12)], busy)).toEqual([span(30, 9, 10), { start: at(30, 10, 30), end: at(30, 12) }]);
    expect(timesThatWork([span(30, 9, 11)], [span(30, 10, 12)], at(30, 8), [span(30, 10, 11)])).toEqual([]);
  });
});
