import { useState, type ReactNode } from "react";
import { Link } from "react-router";
import { Dash, Optional, Needed } from "../../components/ui";
import { useEvents, type Order } from "../../data/queries";
import { formatDay, formatDays } from "../../lib/format";

// When the club needs an order, and the race it's for: an event from Events, or another race typed in. With an
// event linked, the database copies its name and date onto the order (and keeps them in step), so factories and
// clubs, who can't open Events, read the race the same way.

// "Race name · Mar 14, 2027", the name linking to its event for admins; a dash when there's no race.
export function RaceText({ order, linkEvent = false }: { order: Order; linkEvent?: boolean }) {
  if (!order.race_name && !order.race_date) return <Dash />;
  const name = order.race_name && (linkEvent && order.event_id ? <Link to={`/events/${order.event_id}`}>{order.race_name}</Link> : order.race_name);
  return (
    <>
      {name}
      {name && order.race_date && " · "}
      {order.race_date && formatDay(order.race_date)}
    </>
  );
}

// The Needed by and Race lines of an order's details.
export const neededByAndRace = (order: Order, detail: (term: string, value: ReactNode) => ReactNode, linkEvent = false) => (
  <>
    {detail("Needed by", order.needed_by ? formatDay(order.needed_by) : <Dash />)}
    {detail("Race", <RaceText order={order} linkEvent={linkEvent} />)}
  </>
);

const OTHER = "other";

// The admin's order form fields: Needed by, then Race, a choice of event or "Another race" with its name and date.
export function NeededByAndRaceFields({ order }: { order?: Order }) {
  const events = useEvents();
  const [race, setRace] = useState(order?.event_id ?? (order?.race_name || order?.race_date ? OTHER : ""));
  const today = new Date().toLocaleDateString("en-CA"); // The local day, as YYYY-MM-DD.
  // Events from today on, and the one the order is linked to even if it's past.
  const choices = (events.data ?? []).filter((e) => (e.end_date ?? e.event_date) >= today || e.id === order?.event_id);
  return (
    <>
      <label>
        <Optional>Needed by</Optional>
        <input type="date" name="needed_by" defaultValue={order?.needed_by ?? ""} />
      </label>
      <label>
        <Optional>Race</Optional>
        {/* Keyed so the saved event shows once the events have loaded. */}
        <select name="race" key={events.data ? "ready" : "loading"} value={race} onChange={(e) => setRace(e.target.value)}>
          <option value="">No race</option>
          {choices.map((e) => (
            <option key={e.id} value={e.id}>
              {e.name} · {formatDays(e.event_date, e.end_date)}
            </option>
          ))}
          <option value={OTHER}>Another race (not in Events)</option>
        </select>
      </label>
      {race === OTHER && (
        <div className="field-row">
          <label>
            <Optional>Race name</Optional>
            <input name="race_name" maxLength={100} autoComplete="off" defaultValue={order?.event_id ? "" : (order?.race_name ?? "")} />
          </label>
          <label>
            <Needed>Race date</Needed>
            <input type="date" name="race_date" required defaultValue={order?.event_id ? "" : (order?.race_date ?? "")} />
          </label>
        </div>
      )}
    </>
  );
}

// What the fields above save: an event, or another race's name and date, never both (the database fills in an
// event's name and date).
export const neededByAndRaceRow = (v: Record<string, string>) => {
  const other = v.race === OTHER;
  return {
    needed_by: v.needed_by || null,
    event_id: v.race && !other ? v.race : null,
    race_name: other ? v.race_name?.trim() || null : null,
    race_date: other ? v.race_date || null : null,
  };
};
