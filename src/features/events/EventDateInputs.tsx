import { useState } from "react";
import { Needed, Optional } from "../../components/ui";
import { dayCount, plural } from "../../lib/format";

// An event form's Start date and End date (named event_date and end_date), and how many days that makes. The end date
// is left empty for a one-day event; the number of days is worked out, never saved.
export function EventDateInputs({ start: first = "", end: last = "", min }: { start?: string; end?: string | null; min?: string }) {
  const [start, setStart] = useState(first);
  const [end, setEnd] = useState(last ?? "");
  const days = start && (!end || end >= start) ? dayCount(start, end) : null;
  return (
    <>
      <div className="field-row">
        <label>
          <Needed>Start date</Needed>
          <input type="date" name="event_date" required min={min} value={start} onChange={(e) => setStart(e.target.value)} />
        </label>
        <label>
          <Optional>End date</Optional>
          <input type="date" name="end_date" min={start || min} value={end} onChange={(e) => setEnd(e.target.value)} />
        </label>
      </div>
      <p className="muted small" aria-live="polite">
        {days ? `Duration: ${plural(days, "day")}.` : end && start ? "The end date is before the start date." : "Leave the end date empty for a one-day event."}
      </p>
    </>
  );
}

// What's wrong with an event's name and dates, or null.
export const eventProblem = (v: { name?: string; event_date?: string; end_date?: string | null }) =>
  !v.name || !v.event_date
    ? "The event needs a name and a start date."
    : v.end_date && v.end_date < v.event_date
      ? "The end date can't be before the start date."
      : null;
