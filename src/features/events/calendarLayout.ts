import type { RaceEvent } from "../../data/queries";
import { lastDay, monthOf } from "./eventDates";

// The calendar covers 2027 only. A month outside it shows the nearest one inside.
export const MONTHS_2027 = Array.from({ length: 12 }, (_, i) => `2027-${String(i + 1).padStart(2, "0")}`);
const [FIRST, LAST] = [MONTHS_2027[0], MONTHS_2027[11]];
export function calendarMonth(asked: string | null, now: string) {
  if (asked && /^\d{4}-\d{2}$/.test(asked)) return asked < FIRST ? FIRST : asked > LAST ? LAST : asked;
  return MONTHS_2027.includes(monthOf(now)) ? monthOf(now) : FIRST;
}

const addDays = (day: string, n: number) => {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};

// A month's weeks, Monday to Sunday, with the days of the months around it that fill the first and last ones.
export function weeksOf(month: string) {
  const first = `${month}-01`;
  const weeks: string[][] = [];
  let day = addDays(first, -((new Date(`${first}T00:00:00Z`).getUTCDay() + 6) % 7));
  while (monthOf(day) <= month) {
    weeks.push(Array.from({ length: 7 }, (_, i) => addDays(day, i)));
    day = addDays(day, 7);
  }
  return weeks;
}

export const isOn = (e: RaceEvent, day: string) => e.event_date <= day && lastDay(e) >= day;

// How many events a day shows before "+N more".
export const MAX_LANES = 3;

export type Bar = { event: RaceEvent; lane: number; column: number; span: number; before: boolean; after: boolean };

// Where a week's events go: one bar each, across its days in this month, on the first line free. before and after say
// it goes on beyond the bar. more counts, for each day, the events that don't fit.
export function layoutWeek(week: string[], month: string, events: RaceEvent[]) {
  const days = week.filter((d) => monthOf(d) === month);
  const [from, to] = [days[0], days[days.length - 1]];
  const taken: string[] = []; // each line's last day in use
  const bars = events
    .filter((e) => e.event_date <= to && lastDay(e) >= from)
    .sort((a, b) => a.event_date.localeCompare(b.event_date) || lastDay(b).localeCompare(lastDay(a)) || a.name.localeCompare(b.name))
    .map((event): Bar => {
      const start = event.event_date < from ? from : event.event_date;
      const end = lastDay(event) > to ? to : lastDay(event);
      const free = taken.findIndex((last) => last < start);
      const lane = free === -1 ? taken.length : free;
      taken[lane] = end;
      const column = week.indexOf(start);
      return { event, lane, column, span: week.indexOf(end) - column + 1, before: event.event_date < start, after: lastDay(event) > end };
    });
  const hidden = bars.filter((b) => b.lane >= MAX_LANES);
  return {
    bars: bars.filter((b) => b.lane < MAX_LANES),
    lanes: Math.min(taken.length, MAX_LANES),
    more: week.map((_, i) => hidden.filter((b) => b.column <= i && i < b.column + b.span).length),
  };
}
