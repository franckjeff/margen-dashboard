import { useEffect, useState, useSyncExternalStore } from "react";
import { Link, useLocation, useSearchParams } from "react-router";
import { useSignedIn } from "../../auth/AuthProvider";
import { Dialog } from "../../components/Dialog";
import { CheckIcon, PersonIcon } from "../../components/icons";
import type { RaceEvent } from "../../data/queries";
import { formatDays, plural } from "../../lib/format";
import { setUiValue } from "../../lib/uiState";
import { calendarMonth, isOn, layoutWeek, MONTHS_2027, weeksOf } from "./calendarLayout";
import { lastDay, monthOf, monthsOf, today } from "./eventDates";
import { CALENDAR_MONTH, useEventFilters } from "./eventFilters";
import { EventAthletes, useEventsWithPeople, type EventPeople } from "./eventPeople";
import { EventDetails, EVENTS_VIEW, EventViews } from "./EventViews";
import { NextEvent } from "./NextEvent";

// 2027's events a month at a time, with who goes to each. A grid of weeks; on a phone, a list by day.

const longMonth = (month: string) => new Date(`${month}-01T00:00:00`).toLocaleDateString(undefined, { year: "numeric", month: "long" });
const longDay = (day: string) => new Date(`${day}T00:00:00`).toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" });
// Monday to Sunday: 2027 has a Monday on February 1.
const WEEKDAYS = [1, 2, 3, 4, 5, 6, 7].map((d) => new Date(2027, 1, d).toLocaleDateString(undefined, { weekday: "short" }));

const PHONE = "(max-width: 760px)";
const subscribe = (changed: () => void) => {
  const media = window.matchMedia?.(PHONE);
  media?.addEventListener("change", changed);
  return () => media?.removeEventListener("change", changed);
};
const usePhone = () => useSyncExternalStore(subscribe, () => window.matchMedia?.(PHONE).matches ?? false);

export function EventCalendar() {
  const { all, people, loading } = useEventsWithPeople();
  const { controls, shown } = useEventFilters(all, people, "calendar");
  const [params, setParams] = useSearchParams();
  const { search } = useLocation();
  const phone = usePhone();
  const now = today();
  const month = calendarMonth(params.get("month"), now);
  // The window over the calendar: an event, or every event of a day.
  const [open, setOpen] = useState<{ event: string } | { day: string } | null>(null);

  // An event's page leads back here, at this month with these filters; so does the List / Calendar switch.
  useEffect(() => {
    setUiValue(CALENDAR_MONTH, month);
    setUiValue(EVENTS_VIEW, `/events/calendar${search}`);
  }, [month, search]);

  const go = (to: string) => {
    const next = new URLSearchParams(params);
    next.set("month", to);
    setParams(next, { replace: true });
  };
  const at = MONTHS_2027.indexOf(month);
  const inMonth = all.filter((e) => monthsOf(e).includes(month));
  const events = inMonth.filter(shown);
  const openEvent = open && "event" in open ? all.find((e) => e.id === open.event) : undefined;
  const close = () => setOpen(null);
  const showEvent = (e: RaceEvent) => setOpen({ event: e.id });

  return (
    <div className="record-page list-page">
      <div className="page-head">
        <div className="title-block">
          <h1>Events</h1>
          {!loading && (
            <p className="muted">
              <NextEvent all={all} people={people} />
            </p>
          )}
        </div>
        <div className="page-actions">
          <Link to="/events/new" className="button primary">
            Add
          </Link>
        </div>
      </div>
      <EventViews now="calendar" />
      <div className="list-tools">{controls}</div>
      <div className="cal-head">
        <button type="button" disabled={at === 0} onClick={() => go(MONTHS_2027[at - 1])}>
          Previous
        </button>
        <h2 aria-live="polite">
          {longMonth(month)}
          {!loading && ` · ${events.length === inMonth.length ? events.length : `${events.length} of ${inMonth.length}`}`}
        </h2>
        <button type="button" disabled={at === 11} onClick={() => go(MONTHS_2027[at + 1])}>
          Next
        </button>
        <select aria-label="Go to month" value={month} onChange={(e) => go(e.target.value)}>
          {MONTHS_2027.map((m) => (
            <option key={m} value={m}>
              {longMonth(m)}
            </option>
          ))}
        </select>
      </div>
      {loading ?? (
        <>
          {events.length === 0 && (
            <p className="empty">{inMonth.length ? "No events this month match the filters." : "No events this month."}</p>
          )}
          {phone ? (
            <DayList month={month} events={events} people={people} now={now} onOpen={showEvent} />
          ) : (
            <MonthGrid month={month} events={events} people={people} now={now} onOpen={showEvent} onDay={(day) => setOpen({ day })} />
          )}
        </>
      )}
      {openEvent && <EventWindow event={openEvent} people={people} onClose={close} />}
      {open && "day" in open && (
        <Dialog title={longDay(open.day)} onClose={close}>
          <div className="cal-day-list">
            {events
              .filter((e) => isOn(e, open.day))
              .map((e) => (
                <EventChip key={e.id} event={e} people={people} dates={lastDay(e) !== e.event_date} onOpen={showEvent} />
              ))}
          </div>
        </Dialog>
      )}
    </div>
  );
}

type ViewProps = { month: string; events: RaceEvent[]; people: EventPeople; now: string; onOpen: (e: RaceEvent) => void };

function MonthGrid({ month, events, people, now, onOpen, onDay }: ViewProps & { onDay: (day: string) => void }) {
  return (
    <div className="cal">
      <div className="cal-weekdays" aria-hidden="true">
        {WEEKDAYS.map((d) => (
          <span key={d}>{d}</span>
        ))}
      </div>
      {weeksOf(month).map((week) => {
        const { bars, lanes, more } = layoutWeek(week, month, events);
        return (
          <div
            key={week[0]}
            className="cal-week"
            role="group"
            aria-label={`Week of ${longDay(week.find((d) => monthOf(d) === month)!)}`}
            style={{ gridTemplateRows: `auto repeat(${lanes}, auto) 1fr` }}
          >
            {week.map((day, i) => (
              <div
                key={day}
                className={["cal-day", monthOf(day) !== month && "outside", day === now && "today"].filter(Boolean).join(" ")}
                aria-hidden={monthOf(day) !== month || undefined}
                aria-current={day === now ? "date" : undefined}
                style={{ gridColumn: i + 1, gridRow: `1 / span ${lanes + 2}` }}
              >
                <time dateTime={day}>{Number(day.slice(8))}</time>
                {day === now && <span className="cal-today">Today</span>}
              </div>
            ))}
            {bars.map((b) => (
              <EventChip
                key={b.event.id}
                event={b.event}
                people={people}
                onOpen={onOpen}
                className={[b.before && "goes-before", b.after && "goes-after"].filter(Boolean).join(" ")}
                style={{ gridColumn: `${b.column + 1} / span ${b.span}`, gridRow: b.lane + 2 }}
              />
            ))}
            {more.map(
              (n, i) =>
                n > 0 && (
                  <button
                    key={week[i]}
                    type="button"
                    className="cal-more"
                    aria-label={`${n} more on ${longDay(week[i])}: show them all`}
                    style={{ gridColumn: i + 1, gridRow: lanes + 2 }}
                    onClick={() => onDay(week[i])}
                  >
                    +{n} more
                  </button>
                ),
            )}
          </div>
        );
      })}
    </div>
  );
}

// On a phone: the month's days with events. One lasting several days shows once, under its first day this month.
function DayList({ month, events, people, now, onOpen }: ViewProps) {
  const first = `${month}-01`;
  const dayOf = (e: RaceEvent) => (e.event_date < first ? first : e.event_date);
  const days = [...new Set(events.map(dayOf))].sort();
  return (
    <div className="cal-days">
      {days.map((day) => (
        <section key={day} className="cal-day-list">
          <h3>
            {longDay(day)}
            {day === now && <span className="cal-today">Today</span>}
          </h3>
          {events
            .filter((e) => dayOf(e) === day)
            .map((e) => (
              <EventChip key={e.id} event={e} people={people} dates={lastDay(e) !== e.event_date} onOpen={onOpen} />
            ))}
        </section>
      ))}
    </div>
  );
}

// An event: solid with a person and a number when athletes go, an outline when none do; a tick marks an athlete's own.
function EventChip({
  event,
  people,
  dates = false,
  onOpen,
  className = "",
  style,
}: {
  event: RaceEvent;
  people: EventPeople;
  dates?: boolean; // also shows its dates, where its place doesn't
  onOpen: (e: RaceEvent) => void;
  className?: string;
  style?: React.CSSProperties;
}) {
  const n = people.seesGoing ? event.athleteIds.length : 0;
  const mine = Boolean(people.me && event.athleteIds.includes(people.me.id));
  const going = people.seesGoing ? (n ? `${plural(n, "athlete")} going` : "no athletes going") : "";
  return (
    <button
      type="button"
      className={["cal-event", n > 0 && "has-athletes", className].filter(Boolean).join(" ")}
      style={style}
      title={event.name}
      aria-label={[event.name, formatDays(event.event_date, event.end_date), going, mine && "you're going"].filter(Boolean).join(", ")}
      onClick={() => onOpen(event)}
    >
      <span className="cal-name">{event.name}</span>
      {dates && <span className="cal-dates">{formatDays(event.event_date, event.end_date)}</span>}
      {n > 0 && (
        <span className="cal-meta">
          <PersonIcon />
          {n}
          {mine && (
            <span className="cal-mine">
              <CheckIcon />
              Going
            </span>
          )}
        </span>
      )}
    </button>
  );
}

function EventWindow({ event, people, onClose }: { event: RaceEvent; people: EventPeople; onClose: () => void }) {
  const { role } = useSignedIn();
  return (
    <Dialog title={event.name} onClose={onClose}>
      <EventDetails event={event} />
      {(people.seesGoing || role === "athlete") && (
        <section className="cal-window-going">
          <EventAthletes event={event} people={people} />
        </section>
      )}
      <p>
        <Link to={`/events/${event.id}`}>Open the event&apos;s page</Link>
      </p>
    </Dialog>
  );
}
