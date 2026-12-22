import { PlaceInputs } from "../../components/PlaceInputs";
import { EVENT_COUNTRIES } from "../../lib/places";
import { useEffect, useState } from "react";
import { setUiValue, useUiState } from "../../lib/uiState";
import { Link, useNavigate, useSearchParams } from "react-router";
import { useSignedIn } from "../../auth/AuthProvider";
import { useConfirm } from "../../components/Confirm";
import { Dialog } from "../../components/Dialog";
import { ListPage, SortHeader, type ListGroup } from "../../components/ListPage";
import { useNotice } from "../../components/Notice";
import { BackLink, Count, Dash, FormButtons, Missing, OrDash, Optional, QueryGate, loadingState, Needed } from "../../components/ui";
import { useDbAction, useDeleteRecord, useDeleteRecords, useSaveRecord } from "../../data/mutations";
import { useAthletes, useEventAthletes, useEvents, type Athlete, type RaceEvent } from "../../data/queries";
import { dayCount, formatDay, formatDays, fullName, place, plural } from "../../lib/format";
import { deleteManyMessage, deleteMessage, formValues, orNull } from "../../lib/forms";
import { supabase, unwrap } from "../../lib/supabase";
import { EventDateInputs, eventProblem } from "./EventDateInputs";
import { HomeFlag } from "../athletes/athleteFields";

// Events are races. Admins, Marketing, Athlete and Dealer accounts see and add them; whoever added one edits it, as do
// admins and Marketing users; only admins delete them. Who goes: admins and Marketing users see and set it for every
// athlete, an athlete for themselves, and dealers don't see it.

// Today, as YYYY-MM-DD in the user's own time zone, to split upcoming events from past ones.
export const today = (now = new Date()) =>
  `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;

// An event's last day: it's upcoming until that day has passed.
export const lastDay = (e: Pick<RaceEvent, "event_date" | "end_date">) => e.end_date ?? e.event_date;

// "2027-03", shown as "Mar 2027", for the filter by month.
const monthOf = (day: string) => day.slice(0, 7);
const monthLabel = (month: string) => new Date(`${month}-01T00:00:00`).toLocaleDateString(undefined, { year: "numeric", month: "short" });
// Every month an event is on in, e.g. both for one from January 30 to February 2.
function monthsOf(e: RaceEvent) {
  const months = [monthOf(e.event_date)];
  const last = monthOf(lastDay(e));
  while (months.at(-1)! < last) {
    const [y, m] = months.at(-1)!.split("-").map(Number);
    months.push(m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, "0")}`);
  }
  return months;
}
// The filters' choice for events with no country or state, or no athlete going.
const NONE = "none";

const WHEN_GROUPS: ListGroup[] = [
  { key: "upcoming", label: "Upcoming" },
  { key: "past", label: "Past" },
];

function useEventRights(event?: RaceEvent) {
  const { role, userId } = useSignedIn();
  const manager = role === "admin" || role === "marketing";
  return {
    canEdit: manager || (event?.created_by === userId && (role === "athlete" || role === "dealer")),
    canDelete: role === "admin",
    seesAthletes: manager || role === "athlete",
    managesAthletes: manager,
  };
}

// An athlete's own "I'm going" / "I'm not going", on the list and on an event's page.
function GoingButtons({ event, athleteId, going }: { event: RaceEvent; athleteId: string; going: boolean }) {
  const set = useDbAction({
    tables: ["event_athletes"],
    run: async (on: boolean) =>
      unwrap(
        on
          ? await supabase.from("event_athletes").insert({ event_id: event.id, athlete_id: athleteId })
          : await supabase.from("event_athletes").delete().eq("event_id", event.id).eq("athlete_id", athleteId),
      ),
    success: (on) => (on ? `You're going to ${event.name}.` : `You're no longer going to ${event.name}.`),
    failure: (on) => (on ? "Couldn't sign you up" : "Couldn't take you off the event"),
  });
  return going ? (
    <span className="going">
      <span className="badge active-badge">Going</span>
      <button type="button" className="ghost small" disabled={set.isPending} onClick={() => set.mutate(false)} aria-label={`I'm not going to ${event.name}`}>
        I&apos;m not going
      </button>
    </span>
  ) : (
    <button type="button" className="primary small" disabled={set.isPending} onClick={() => set.mutate(true)} aria-label={`I'm going to ${event.name}`}>
      I&apos;m going
    </button>
  );
}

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
  const ask = useConfirm();
  const { canDelete, seesAthletes } = useEventRights();
  const { role } = useSignedIn();
  const events = useEvents();
  const removeMany = useDeleteRecords("events", "events");
  // An athlete's own athlete, to sign up with from the list.
  const athletes = useAthletes();
  const me = role === "athlete" ? athletes.data?.[0] : undefined;

  if (id && id !== "new") {
    return (
      <QueryGate queries={[events]}>
        {() => {
          const event = events.data!.find((e) => e.id === id);
          return event ? <EventPage event={event} editing={editing} /> : <Missing back="/events" backLabel="Events" what="event" />;
        }}
      </QueryGate>
    );
  }

  const all = events.data ?? [];
  const now = today();
  return <EventList all={all} now={now} me={me} canDelete={canDelete} seesAthletes={seesAthletes} ask={ask} removeMany={removeMany} athletes={athletes.data ?? []} loading={loadingState([events])} newEvent={id === "new"} role={role} />;
}

// The Events list's filters live in its link (#/events?country=…&region=…&month=…&athletes=…), so a filtered list
// can be shared. They're also remembered: opening Events again with none in the link brings back the last ones.
const FILTER_KEYS = ["country", "region", "month", "athletes"] as const;
type FilterKey = (typeof FILTER_KEYS)[number];
const LAST_FILTERS = "eventsListFilters";
// The Athletes filter's choices besides one athlete: events with anyone going.
const WITH = "with";

function useEventFilters() {
  const [params, setParams] = useSearchParams();
  const [last] = useUiState(LAST_FILTERS, "");
  const kept = new URLSearchParams();
  for (const k of FILTER_KEYS) if (params.get(k)) kept.set(k, params.get(k)!);
  const now = kept.toString();
  useEffect(() => {
    if (!now && last) setParams(new URLSearchParams(last), { replace: true });
    // Only when the list opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // Remembers the filters in the link, however they got there (a shared link included).
  useEffect(() => {
    if (now) setUiValue(LAST_FILTERS, now);
  }, [now]);
  const write = (next: URLSearchParams) => {
    setParams(next, { replace: true });
    const nextKept = new URLSearchParams();
    for (const k of FILTER_KEYS) if (next.get(k)) nextKept.set(k, next.get(k)!);
    setUiValue(LAST_FILTERS, nextKept.toString());
  };
  const get = (key: FilterKey) => params.get(key) ?? "";
  const set = (key: FilterKey) => (value: string) => {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value);
    else next.delete(key);
    write(next);
  };
  const clear = () => {
    const next = new URLSearchParams(params);
    for (const k of FILTER_KEYS) next.delete(k);
    write(next);
  };
  return { get, set, clear };
}

// The Events list, with its filters by country, region, month and (for admins and Marketing) athletes going. Each
// filter only offers what the events have.
function EventList({
  all,
  now,
  me,
  canDelete,
  seesAthletes,
  ask,
  removeMany,
  athletes,
  loading,
  newEvent,
  role,
}: {
  all: RaceEvent[];
  now: string;
  me: { id: string } | undefined;
  canDelete: boolean;
  seesAthletes: boolean;
  ask: ReturnType<typeof useConfirm>;
  removeMany: ReturnType<typeof useDeleteRecords>;
  athletes: Athlete[];
  loading: ReturnType<typeof loadingState>;
  newEvent: boolean;
  role: string;
}) {
  const filter = useEventFilters();
  const [country, setCountry] = [filter.get("country"), filter.set("country")];
  const [state, setState] = [filter.get("region"), filter.set("region")];
  const [month, setMonth] = [filter.get("month"), filter.set("month")];
  const [athlete, setAthlete] = [filter.get("athletes"), filter.set("athletes")];
  const filtersAthletes = seesAthletes && role !== "athlete";
  const sorted = (values: string[]) => [...new Set(values)].sort((a, b) => a.localeCompare(b));
  const countries = sorted(all.flatMap((e) => (e.country ? [e.country] : [])));
  const countryNow = country === NONE || countries.includes(country) ? country : "";
  const inCountry = (e: RaceEvent) => countryNow === "" || (countryNow === NONE ? !e.country : e.country === countryNow);
  // States of the chosen country only, so the list stays short.
  const states = sorted(all.filter(inCountry).flatMap((e) => (e.state ? [e.state] : [])));
  const stateNow = state === NONE || states.includes(state) ? state : "";
  const months = [...new Set(all.flatMap(monthsOf))].sort();
  const monthNow = months.includes(month) ? month : "";
  // Athletes going to at least one event, A to Z.
  const goingIds = new Set(all.flatMap((e) => e.athleteIds));
  const goingAthletes = athletes.filter((a) => goingIds.has(a.id));
  const athleteById = new Map(athletes.map((a) => [a.id, a]));
  const athleteNow = athlete === NONE || athlete === WITH || goingAthletes.some((a) => a.id === athlete) ? athlete : "";
  const filtered = Boolean(countryNow || stateNow || monthNow || (filtersAthletes && athleteNow));
  const shown = (e: RaceEvent) =>
    inCountry(e) &&
    (stateNow === "" || (stateNow === NONE ? !e.state : e.state === stateNow)) &&
    (monthNow === "" || monthsOf(e).includes(monthNow)) &&
    (!filtersAthletes ||
      athleteNow === "" ||
      (athleteNow === NONE ? e.athleteIds.length === 0 : athleteNow === WITH ? e.athleteIds.length > 0 : e.athleteIds.includes(athleteNow)));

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
        filters={
          <>
            <select className="filter" aria-label="Filter by country" value={countryNow} onChange={(e) => setCountry(e.target.value)}>
              <option value="">All countries</option>
              {countries.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
              <option value={NONE}>No country</option>
            </select>
            <select className="filter" aria-label="Filter by region" value={stateNow} onChange={(e) => setState(e.target.value)}>
              <option value="">All regions</option>
              {states.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
              <option value={NONE}>No region</option>
            </select>
            <select className="filter" aria-label="Filter by month" value={monthNow} onChange={(e) => setMonth(e.target.value)}>
              <option value="">All months</option>
              {months.map((m) => (
                <option key={m} value={m}>
                  {monthLabel(m)}
                </option>
              ))}
            </select>
            {filtersAthletes && (
              <select className="filter" aria-label="Filter by athlete" value={athleteNow} onChange={(e) => setAthlete(e.target.value)}>
                <option value="">All athletes</option>
                <option value={WITH}>With athletes</option>
                <option value={NONE}>Without athletes</option>
                {goingAthletes.length > 0 && (
                  <optgroup label="Going">
                    {goingAthletes.map((a) => (
                      <option key={a.id} value={a.id}>
                        {fullName(a)}
                      </option>
                    ))}
                  </optgroup>
                )}
              </select>
            )}
            {filtered && (
              <button type="button" className="ghost small" onClick={filter.clear}>
                Clear filters
              </button>
            )}
          </>
        }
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
            <SortHeader column="date">Start date</SortHeader>
            <SortHeader column="end">End date</SortHeader>
            <SortHeader column="days">Duration</SortHeader>
            <SortHeader column="name">Name</SortHeader>
            <SortHeader column="state">Region</SortHeader>
            <SortHeader column="country">Country</SortHeader>
            {seesAthletes && (
              <SortHeader column="attending" className={role === "athlete" ? "num" : undefined}>
                {role === "athlete" ? "Are you going?" : "Athletes"}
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
          sort: { date: e.event_date, end: lastDay(e), days: dayCount(e.event_date, e.end_date), name: e.name, state: e.state, country: e.country, attending: e.attending },
          cells: (
            <>
              <td className="nowrap">{formatDay(e.event_date)}</td>
              <td className="nowrap">
                <OrDash>{e.end_date && formatDay(e.end_date)}</OrDash>
              </td>
              <td className="nowrap">{plural(dayCount(e.event_date, e.end_date), "day")}</td>
              <td className="wrap-cell">
                <Link to={`/events/${e.id}`} className="strong">
                  {e.name}
                </Link>
              </td>
              <td>
                <OrDash>{e.state}</OrDash>
              </td>
              <td>
                <OrDash>{e.country}</OrDash>
              </td>
              {seesAthletes && (
                <td className={role === "athlete" ? "num" : "going-names"}>
                  {role !== "athlete" ? (
                    <GoingNames ids={e.athleteIds} count={e.attending} byId={athleteById} />
                  ) : me ? (
                    <GoingButtons event={e} athleteId={me.id} going={e.attending > 0} />
                  ) : (
                    <Dash />
                  )}
                </td>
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
function GoingNames({ ids, count, byId }: { ids: string[]; count: number; byId: Map<string, Athlete> }) {
  const going = ids.flatMap((id) => {
    const a = byId.get(id);
    return a ? [a] : [];
  });
  if (count === 0) return <Dash />;
  if (going.length === 0) return <>{count}</>;
  const short = (a: Athlete) => {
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

function EventPage({ event, editing }: { event: RaceEvent; editing: boolean }) {
  const navigate = useNavigate();
  const ask = useConfirm();
  const { canEdit, canDelete, seesAthletes } = useEventRights(event);
  const remove = useDeleteRecord("events");
  return (
    <>
      <BackLink to="/events">Events</BackLink>
      <div className="page-head">
        <div className="title-block">
          <h1>{event.name}</h1>
          <p className="muted">
            {formatDays(event.event_date, event.end_date)} · {plural(dayCount(event.event_date, event.end_date), "day")}
            {place(event) && ` · ${place(event)}`}
          </p>
        </div>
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
      <div className="detail-grid stacked titles-outside">
        {/* Beside the athletes going, for those who see them; full width otherwise. */}
        <section className={seesAthletes ? "card section half" : "card section"}>
          {/* Edit sits on the section it changes and opens a window over the page. */}
          <div className="section-head">
            <h2>Event details</h2>
            {canEdit && (
              <Link to={`/events/${event.id}/edit`} className="button small">
                Edit
              </Link>
            )}
          </div>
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
        </section>
        {seesAthletes && (
          <section className="card section half">
            <EventAthletes event={event} />
          </section>
        )}
      </div>
      {editing && canEdit && (
        <Dialog title="Edit event" onClose={() => navigate(`/events/${event.id}`)}>
          <EventForm event={event} />
        </Dialog>
      )}
    </>
  );
}

// The athletes going: admins and Marketing users add and remove any; an athlete sees and sets only themselves.
function EventAthletes({ event }: { event: RaceEvent }) {
  const { managesAthletes } = useEventRights(event);
  const going = useEventAthletes(event.id);
  const athletes = useAthletes();
  const [picked, setPicked] = useState("");
  const own = going.data ?? [];
  const goingIds = new Set(own.map((g) => g.athlete_id));
  const me = managesAthletes ? undefined : athletes.data?.[0];

  const add = useDbAction({
    tables: ["event_athletes"],
    run: async (athleteId: string) => unwrap(await supabase.from("event_athletes").insert({ event_id: event.id, athlete_id: athleteId })),
    success: () => "Added the athlete.",
    failure: () => "Couldn't add the athlete",
  });
  const remove = useDbAction({
    tables: ["event_athletes"],
    run: async (athleteId: string) => unwrap(await supabase.from("event_athletes").delete().eq("event_id", event.id).eq("athlete_id", athleteId)),
    success: () => "Removed the athlete.",
    failure: () => "Couldn't remove the athlete",
  });

  if (!managesAthletes) {
    return (
      <>
        <h2>Are you going?</h2>
        {loadingState([going, athletes]) ??
          (!me ? (
            <p className="empty">Your account isn&apos;t linked to an athlete page yet, so you can&apos;t sign up to events.</p>
          ) : (
            <GoingButtons event={event} athleteId={me.id} going={goingIds.has(me.id)} />
          ))}
      </>
    );
  }

  const choices = (athletes.data ?? []).filter((a) => !goingIds.has(a.id));
  return (
    <>
      <h2>
        Athletes going <Count n={own.length} />
      </h2>
      {loadingState([going]) ??
        (own.length ? (
          <ul className="race-list">
            {own.map(
              (g) =>
                g.athlete && (
                  <li key={g.athlete_id}>
                    <HomeFlag athlete={g.athlete} />
                    <Link to={`/athletes/${g.athlete_id}`} className="strong">
                      {fullName(g.athlete)}
                    </Link>
                    <span className="muted">{place(g.athlete)}</span>
                    <button
                      type="button"
                      className="ghost small"
                      aria-label={`Remove ${fullName(g.athlete)}`}
                      disabled={remove.isPending}
                      onClick={() => remove.mutate(g.athlete_id)}
                    >
                      Remove
                    </button>
                  </li>
                ),
            )}
          </ul>
        ) : (
          <p className="empty">No athletes are going yet.</p>
        ))}
      <form
        className="inline-add"
        onSubmit={(e) => {
          e.preventDefault();
          if (picked) add.mutate(picked, { onSuccess: () => setPicked("") });
        }}
      >
        <select aria-label="Athlete to add" value={picked} onChange={(e) => setPicked(e.target.value)} disabled={athletes.isPending}>
          <option value="">{choices.length ? "Choose an athlete…" : "Every athlete is going"}</option>
          {choices.map((a) => (
            <option key={a.id} value={a.id}>
              {fullName(a)}
            </option>
          ))}
        </select>
        <button type="submit" disabled={!picked || add.isPending}>
          Add athlete
        </button>
      </form>
    </>
  );
}
