import { Link } from "react-router";
import { OrDash } from "../../components/ui";
import type { RaceEvent } from "../../data/queries";
import { dayCount, formatDay, plural } from "../../lib/format";
import { useCalendarLink } from "./eventFilters";

// Where an event's page leads back to: the list, or the calendar with its month and filters.
export const EVENTS_VIEW = "eventsView";

// Events as a list or a calendar. Going from one to the other keeps the filters.
export function EventViews({ now }: { now: "list" | "calendar" }) {
  const calendar = useCalendarLink();
  return (
    <nav className="view-switch" aria-label="Show events as">
      <Link to="/events" aria-current={now === "list" ? "page" : undefined}>
        List
      </Link>
      <Link to={calendar} aria-current={now === "calendar" ? "page" : undefined}>
        Calendar
      </Link>
    </nav>
  );
}

// An event's dates and place, on its page and in the calendar's window.
export function EventDetails({ event }: { event: RaceEvent }) {
  return (
    <dl className="details across">
      <div>
        <dt>Start date</dt>
        <dd>{formatDay(event.event_date)}</dd>
      </div>
      <div>
        <dt>End date</dt>
        <dd>
          <OrDash>{event.end_date && formatDay(event.end_date)}</OrDash>
        </dd>
      </div>
      <div>
        <dt>Duration</dt>
        <dd>{plural(dayCount(event.event_date, event.end_date), "day")}</dd>
      </div>
      <div>
        <dt>Region</dt>
        <dd>
          <OrDash>{event.state}</OrDash>
        </dd>
      </div>
      <div>
        <dt>Country</dt>
        <dd>
          <OrDash>{event.country}</OrDash>
        </dd>
      </div>
    </dl>
  );
}
