import { useState } from "react";
import { Link, useNavigate } from "react-router";
import { useSignedIn } from "../../auth/AuthProvider";
import { useConfirm } from "../../components/Confirm";
import { Dialog } from "../../components/Dialog";
import { ListPage, SortHeader, type ListGroup } from "../../components/ListPage";
import { useNotice } from "../../components/Notice";
import { BackLink, Count, Dash, FormButtons, Missing, OrDash, Optional, QueryGate, loadingState, Needed } from "../../components/ui";
import { useDbAction, useDeleteRecord, useDeleteRecords, useSaveRecord } from "../../data/mutations";
import { useAthletes, useEventAthletes, useEvents, type RaceEvent } from "../../data/queries";
import { formatDay, fullName, place } from "../../lib/format";
import { deleteManyMessage, deleteMessage, formValues, orNull } from "../../lib/forms";
import { supabase, unwrap } from "../../lib/supabase";
import { HomeFlag } from "../athletes/athleteFields";

// Events are races. Admins, Marketing, Athlete and Dealer accounts see and add them; whoever added one edits it, as do
// admins and Marketing users; only admins delete them. Who goes: admins and Marketing users see and set it for every
// athlete, an athlete for themselves, and dealers don't see it.

// Today, as YYYY-MM-DD in the user's own time zone, to split upcoming events from past ones.
export const today = (now = new Date()) =>
  `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;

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
          const row = { name: v.name.trim(), event_date: v.event_date, state: orNull(v.state), country: orNull(v.country) };
          if (!row.name || !row.event_date) return notify("error", "The event needs a name and a date.");
          save.mutate({ row, id: event?.id, label: row.name });
        }}
      >
        <label>
          <Needed>Name</Needed>
          <input name="name" required autoFocus autoComplete="off" maxLength={200} defaultValue={event?.name} placeholder="e.g. Molokai Hoe" />
        </label>
        <label>
          <Needed>Date</Needed>
          <input type="date" name="event_date" required defaultValue={event?.event_date} />
        </label>
        <div className="field-row">
          <label>
            <Optional>State</Optional>
            <input name="state" autoComplete="off" maxLength={100} defaultValue={event?.state ?? ""} placeholder="e.g. Hawaii" />
          </label>
          <label>
            <Optional>Country</Optional>
            <input name="country" autoComplete="off" maxLength={100} defaultValue={event?.country ?? ""} placeholder="e.g. United States" />
          </label>
        </div>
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
  return (
    <>
      {id === "new" && <AddEvent />}
      <ListPage
        title="Events"
        count={all.length}
        newTo="/events/new"
        newLabel="Add"
        placeholder="Search events"
        loading={loadingState([events])}
        groups={WHEN_GROUPS}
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
            <SortHeader column="date">Date</SortHeader>
            <SortHeader column="name">Name</SortHeader>
            <SortHeader column="state">State</SortHeader>
            <SortHeader column="country">Country</SortHeader>
            {seesAthletes && (
              <SortHeader column="attending" className="num">
                {role === "athlete" ? "Are you going?" : "Athletes"}
              </SortHeader>
            )}
          </>
        }
        rows={all.map((e) => ({
          key: e.id,
          to: `/events/${e.id}`,
          label: e.name,
          group: e.event_date < now ? "past" : "upcoming",
          search: `${e.name} ${place(e)}`.toLowerCase(),
          sort: { date: e.event_date, name: e.name, state: e.state, country: e.country, attending: e.attending },
          cells: (
            <>
              <td className="nowrap">{formatDay(e.event_date)}</td>
              <td>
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
                <td className="num">
                  {role !== "athlete" ? (
                    e.attending || <Dash />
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
            {formatDay(event.event_date)}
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
              <dt>Date</dt>
              <dd>{formatDay(event.event_date)}</dd>
            </div>
            <div>
              <dt>State</dt>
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
