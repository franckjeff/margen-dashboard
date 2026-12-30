import { useEffect, type ReactNode } from "react";
import { Link, useNavigate } from "react-router";
import { useSignedIn } from "../../auth/AuthProvider";
import { useConfirm } from "../../components/Confirm";
import { Dialog } from "../../components/Dialog";
import { ListPage, SortHeader, type ListGroup } from "../../components/ListPage";
import { useNotice } from "../../components/Notice";
import { PlaceInputs } from "../../components/PlaceInputs";
import { BackLink, Dash, FormButtons, Missing, Needed, Optional, OrDash } from "../../components/ui";
import { useDeleteRecord, useDeleteRecords, useSaveRecord } from "../../data/mutations";
import type { RaceEvent } from "../../data/queries";
import { dayCount, formatDays, fullName, place, plural } from "../../lib/format";
import { deleteManyMessage, deleteMessage, formValues, orNull } from "../../lib/forms";
import { EVENT_COUNTRIES } from "../../lib/places";
import { setUiValue, useUiState } from "../../lib/uiState";
import { EventDateInputs, eventProblem } from "./EventDateInputs";
import { EVENTS_VIEW, EventViews } from "./EventViews";
import { NextEvent } from "./NextEvent";
import { daysAway } from "../../components/StepLine";
import { lastDay, today } from "./eventDates";
import { useEventFilters } from "./eventFilters";
import { EventAthletes, GoingButtons, useEventRights, useEventsWithPeople, type EventPeople, type Goer } from "./eventPeople";

// Events are races. Admins, Marketing, Athlete and Dealer accounts see and add them; whoever added one edits it, as do
// admins and Marketing users; only admins delete them. Who goes: admins and Marketing users see and set it for every
// athlete; athletes see everyone by name and flag and set it for themselves; dealers don't see it.

const WHEN_GROUPS: ListGroup[] = [
  { key: "upcoming", label: "Upcoming" },
  { key: "past", label: "Past" },
];

function EventForm({ event }: { event?: RaceEvent }) {
  const save = useSaveRecord("events");
  const { notify } = useNotice();
  const back = event ? `/events/${event.id}` : "/events";
  return (
    <>
      <form
        className="stack"
        onSubmit={(e) => {
          const v = formValues(e);
          const row = { name: v.name.trim(), event_date: v.event_date, end_date: orNull(v.end_date), state: orNull(v.state), country: orNull(v.country) };
          const problem = eventProblem(row);
          if (problem) return notify("error", problem);
          save.mutate({ row, id: event?.id, label: row.name });
        }}
      >
        <label>
          <Needed>Name</Needed>
          <input name="name" required autoFocus autoComplete="off" maxLength={200} defaultValue={event?.name} placeholder="e.g. Molokai Hoe" />
        </label>
        <EventDateInputs start={event?.event_date} end={event?.end_date} />
        <PlaceInputs
          countryName="country"
          stateName="state"
          country={event?.country}
          state={event?.state}
          countryLabel={<Optional>Country</Optional>}
          stateLabel={<Optional>Region</Optional>}
          countries={EVENT_COUNTRIES}
        />
        <FormButtons label={event ? "Save changes" : "Add event"} cancel={back} busy={save.isPending} />
      </form>
    </>
  );
}

function AddEvent() {
  const navigate = useNavigate();
  return (
    <Dialog title="Add event" onClose={() => navigate("/events")}>
      <EventForm />
    </Dialog>
  );
}

export function EventsPage({ id, editing = false }: { id?: string; editing?: boolean }) {
  const { all, people, loading } = useEventsWithPeople();

  if (id && id !== "new") {
    if (loading) return loading;
    const event = all.find((e) => e.id === id);
    return event ? <EventPage event={event} people={people} editing={editing} /> : <Missing back="/events" backLabel="Events" what="event" />;
  }
  return <EventList all={all} people={people} loading={loading} newEvent={id === "new"} />;
}

// The Events list, with its filters by country, region, month and athletes going.
function EventList({ all, people, loading, newEvent }: { all: RaceEvent[]; people: EventPeople; loading: ReactNode; newEvent: boolean }) {
  const { role } = useSignedIn();
  const { canDelete } = useEventRights();
  const ask = useConfirm();
  const removeMany = useDeleteRecords("events", "events");
  const { controls, shown } = useEventFilters(all, people, "list");
  const { me } = people;
  const asksGoing = role === "athlete" || Boolean(me);
  const now = today();
  // An event's page leads back here, not to the calendar.
  useEffect(() => setUiValue(EVENTS_VIEW, "/events"), []);

  return (
    <>
      {newEvent && <AddEvent />}
      <ListPage
        title="Events"
        countShown
        newTo="/events/new"
        newLabel="Add"
        placeholder="Search events"
        loading={loading}
        groups={WHEN_GROUPS}
        intro={!loading && <NextEvent all={all} people={people} />}
        views={<EventViews now="list" />}
        filters={controls}
        deletion={
          canDelete
            ? {
                nouns: "events",
                busy: removeMany.isPending,
                onDelete: async (ids, done) => {
                  const picked = all.filter((e) => ids.includes(e.id));
                  if (await ask(deleteManyMessage(picked.map((e) => e.name), "events", ["Who was going to them is forgotten too."])))
                    removeMany.mutate(picked.map((e) => ({ id: e.id, label: e.name })), { onSettled: done });
                },
              }
            : undefined
        }
        head={
          <>
            <SortHeader column="date">When</SortHeader>
            <SortHeader column="name">Event</SortHeader>
            <SortHeader column="place" className="hide-sm">
              Where
            </SortHeader>
            <SortHeader column="days" className="hide-sm">
              How long
            </SortHeader>
            {people.seesGoing && <SortHeader column="attending">Athletes</SortHeader>}
            {asksGoing && (
              <SortHeader column="mine" className="num">
                Are you going?
              </SortHeader>
            )}
          </>
        }
        rows={all.map((e) => ({
          key: e.id,
          filteredOut: !shown(e),
          to: `/events/${e.id}`,
          label: e.name,
          group: lastDay(e) < now ? "past" : "upcoming",
          search: `${e.name} ${place(e)}`.toLowerCase(),
          sort: { date: e.event_date, days: dayCount(e.event_date, e.end_date), name: e.name, place: [e.country, e.state].filter(Boolean).join(" "), attending: e.attending, mine: me && e.athleteIds.includes(me.id) ? 1 : 0 },
          cells: (
            <>
              <td className="two-lines">
                <span className="strong">{formatDays(e.event_date, e.end_date)}</span>
                {lastDay(e) >= now && <span className="muted small">{e.event_date <= now ? "On now" : daysAway(e.event_date)}</span>}
              </td>
              <td className="wrap">
                <Link to={`/events/${e.id}`}>{e.name}</Link>
              </td>
              <td className="hide-sm">
                <OrDash>{place(e)}</OrDash>
              </td>
              <td className="hide-sm">{plural(dayCount(e.event_date, e.end_date), "day")}</td>
              {people.seesGoing && (
                <td className="going-names">
                  <GoingNames ids={e.athleteIds} count={e.attending} byId={people.byId} />
                </td>
              )}
              {asksGoing && (
                <td className="num">{me ? <GoingButtons event={e} athleteId={me.id} going={e.athleteIds.includes(me.id)} /> : <Dash />}</td>
              )}
            </>
          ),
        }))}
      />
    </>
  );
}

// Who's going, by name: the first two as "Kalae H.", then "+3" for the rest; everyone's full name on hover. Before
// the athletes have loaded, just how many.
function GoingNames({ ids, count, byId }: { ids: string[]; count: number; byId: Map<string, Goer> }) {
  const going = ids.flatMap((id) => {
    const a = byId.get(id);
    return a ? [a] : [];
  });
  if (count === 0) return <Dash />;
  if (going.length === 0) return <>{count}</>;
  const short = (a: Goer) => {
    const [first, ...rest] = fullName(a).split(" ");
    const last = rest.at(-1);
    return last ? `${first} ${last[0]}.` : first;
  };
  const extra = count - Math.min(2, going.length);
  return (
    <span title={going.map(fullName).join(", ")}>
      {going.slice(0, 2).map(short).join(", ")}
      {extra > 0 && <span className="muted"> +{extra}</span>}
    </span>
  );
}

function EventPage({ event, people, editing }: { event: RaceEvent; people: EventPeople; editing: boolean }) {
  const navigate = useNavigate();
  const ask = useConfirm();
  const { canEdit, canDelete, seesAthletes } = useEventRights(event);
  const remove = useDeleteRecord("events");
  // Back to the list, or to the calendar at the month it was opened from.
  const [back] = useUiState(EVENTS_VIEW, "/events");
  const days = dayCount(event.event_date, event.end_date);
  const over = lastDay(event) < today();
  const now = !over && event.event_date <= today();
  return (
    <div className="record-page event-page">
      <BackLink to={back}>Events</BackLink>
      <div className="page-head">
        <div className="title-block">
          <h1>{event.name}</h1>
          <p className="muted">{place(event) || "No location yet"}</p>
        </div>
        <div className="page-actions">
          {canEdit && (
            <Link to={`/events/${event.id}/edit`} className="button">
              Edit
            </Link>
          )}
          {canDelete && (
            <button
              type="button"
              className="danger"
              disabled={remove.isPending}
              onClick={async () => {
                if (await ask(deleteMessage(event.name, ["Who was going to it is forgotten too."]))) remove.mutate({ id: event.id, label: event.name });
              }}
            >
              Delete
            </button>
          )}
        </div>
      </div>
      <section className="card" aria-label="Event details">
        <div className="record-facts first">
          <div>
            <h3>When</h3>
            <p className="big-day">{formatDays(event.event_date, event.end_date)}</p>
            <p className={now ? "warn-text strong" : "muted"}>{now ? "On now" : over ? "Over" : daysAway(event.event_date)}</p>
          </div>
          <div>
            <h3>How long</h3>
            <p className="big-day">{plural(days, "day")}</p>
          </div>
          <div>
            <h3>Where</h3>
            <p className="big-day">{event.state || event.country || "Not given yet"}</p>
            {event.state && <p className="muted">{event.country}</p>}
          </div>
        </div>
      </section>
      {seesAthletes && (
        <section className="card section">
          <EventAthletes event={event} people={people} />
        </section>
      )}
      {editing && canEdit && (
        <Dialog title="Edit event" onClose={() => navigate(`/events/${event.id}`)}>
          <EventForm event={event} />
        </Dialog>
      )}
    </div>
  );
}
