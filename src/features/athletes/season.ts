import { formatDays } from "../../lib/format";

type Race = { event_id: string; event: { name: string; event_date: string; end_date?: string | null } | null };
export type SeasonDot = { id: string; name: string; days: string; date: string; at: number; past: boolean; next: boolean; label: null | "right" | "left" };

// How much of the line a name takes, in percent: names closer than this would run into each other.
export const NAME_WIDTH = 16;

const yearOf = (day: string) => Number(day.slice(0, 4));
// Where a day falls in its year, in percent.
export function placeInYear(day: string): number {
  const [start, end] = [Date.UTC(yearOf(day), 0, 1), Date.UTC(yearOf(day) + 1, 0, 1)];
  return ((Date.parse(`${day}T00:00:00Z`) - start) / (end - start)) * 100;
}

// An athlete's season: the year of their next event (or of their last one, when none are left), every event in it as a
// dot, and the names that fit without touching: the next one first, then the ones after it, then past ones.
export function seasonOf(races: Race[], today: string) {
  const events = races
    .flatMap((r) => (r.event ? [{ id: r.event_id, ...r.event }] : []))
    .sort((a, b) => a.event_date.localeCompare(b.event_date));
  const isPast = (e: (typeof events)[number]) => (e.end_date ?? e.event_date) < today;
  const next = events.find((e) => !isPast(e));
  const year = yearOf((next ?? events.at(-1))?.event_date ?? today);
  const dots: SeasonDot[] = events
    .filter((e) => yearOf(e.event_date) === year)
    .map((e) => ({
      id: e.id,
      name: e.name,
      days: formatDays(e.event_date, e.end_date),
      date: e.event_date,
      at: placeInYear(e.event_date),
      past: isPast(e),
      next: e.id === next?.id,
      label: null,
    }));
  const taken: [number, number][] = [];
  for (const dot of [...dots.filter((d) => !d.past), ...dots.filter((d) => d.past).reverse()]) {
    // A name near the end of the year goes to the left of its dot, to stay inside the card.
    const side = dot.at > 100 - NAME_WIDTH ? "left" : "right";
    const [from, to] = side === "right" ? [dot.at, dot.at + NAME_WIDTH] : [dot.at - NAME_WIDTH, dot.at];
    if (taken.some(([a, b]) => from < b && to > a)) continue;
    taken.push([from, to]);
    dot.label = side;
  }
  const passed = yearOf(today) > year ? 100 : yearOf(today) < year ? 0 : placeInYear(today);
  return { year, dots, passed };
}
