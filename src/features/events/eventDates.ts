import type { RaceEvent } from "../../data/queries";

// Today, as YYYY-MM-DD in the user's own time zone, to split upcoming events from past ones.
export const today = (now = new Date()) =>
  `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;

// An event's last day: it's upcoming until that day has passed.
export const lastDay = (e: Pick<RaceEvent, "event_date" | "end_date">) => e.end_date ?? e.event_date;

// "2027-03", shown as "Mar 2027", for the filter by month.
export const monthOf = (day: string) => day.slice(0, 7);
export const monthLabel = (month: string) => new Date(`${month}-01T00:00:00`).toLocaleDateString(undefined, { year: "numeric", month: "short" });
// Every month an event is on in, e.g. both for one from January 30 to February 2.
export function monthsOf(e: RaceEvent) {
  const months = [monthOf(e.event_date)];
  const last = monthOf(lastDay(e));
  while (months.at(-1)! < last) {
    const [y, m] = months.at(-1)!.split("-").map(Number);
    months.push(m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, "0")}`);
  }
  return months;
}
