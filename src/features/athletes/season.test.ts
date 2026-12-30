import { NAME_WIDTH, seasonOf } from "./season";

const race = (id: string, day: string, end?: string) => ({ event_id: id, event: { name: id, event_date: day, end_date: end ?? null } });
const names = (s: ReturnType<typeof seasonOf>) => s.dots.filter((d) => d.label).map((d) => d.id);

describe("An athlete's season", () => {
  it("is the year of the next event, with that one highlighted", () => {
    const s = seasonOf([race("b", "2027-03-07"), race("a", "2027-01-10"), race("old", "2026-05-01")], "2026-12-30");
    expect(s.year).toBe(2027);
    expect(s.dots.map((d) => [d.id, d.next])).toEqual([["a", true], ["b", false]]);
    expect(s.passed).toBe(0);
  });

  it("counts an event that's on today as still to come", () => {
    const s = seasonOf([race("a", "2027-01-10", "2027-01-12")], "2027-01-11");
    expect(s.dots[0]).toMatchObject({ next: true, past: false });
  });

  it("names the next event first, and only names that don't touch", () => {
    // Every week of the year.
    const all = Array.from({ length: 50 }, (_, i) => race(`e${i}`, new Date(Date.UTC(2027, 0, 3 + i * 7)).toISOString().slice(0, 10)));
    const s = seasonOf(all, "2027-06-01");
    const next = s.dots.find((d) => d.next)!;
    expect(next.label).toBe("right");
    const spans = s.dots.filter((d) => d.label).map((d) => (d.label === "right" ? d.at : d.at - NAME_WIDTH)).sort((a, b) => a - b);
    spans.slice(1).forEach((from, i) => expect(from - spans[i]).toBeGreaterThanOrEqual(NAME_WIDTH - 1e-9));
    expect(spans[0]).toBeGreaterThanOrEqual(0);
    expect(spans.at(-1)! + NAME_WIDTH).toBeLessThanOrEqual(100);
  });

  it("puts a December name to the left of its dot", () => {
    expect(seasonOf([race("a", "2027-12-20")], "2027-01-01").dots[0].label).toBe("left");
  });

  it("shows the last season when nothing's left, and this year when there's nothing at all", () => {
    expect(names(seasonOf([race("a", "2027-03-01")], "2027-11-01"))).toEqual(["a"]);
    expect(seasonOf([], "2026-12-30")).toMatchObject({ year: 2026, dots: [] });
  });
});
