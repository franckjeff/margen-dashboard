import { useState } from "react";
import { Link } from "react-router";
import { useSignedIn } from "../../auth/AuthProvider";
import { todayIso } from "../../components/DatePicker";
import { SearchSelect } from "../../components/SearchSelect";
import { Count, loadingState } from "../../components/ui";
import { useDbAction } from "../../data/mutations";
import { useAthleteRaces, useEvents } from "../../data/queries";
import { formatDays, place } from "../../lib/format";
import { supabase, unwrap } from "../../lib/supabase";

// How many show before Show all.
const FIRST = 8;

// The events an athlete goes to, on their page: admins and Marketing users, and the athlete on their own page, add
// and remove them.
export function AthleteRaces({ athleteId }: { athleteId: string }) {
  const { role, athleteId: myId } = useSignedIn();
  const races = useAthleteRaces(athleteId);
  const events = useEvents();
  const [picked, setPicked] = useState("");
  // Changed after each add, so the search box starts empty again.
  const [round, setRound] = useState(0);
  const [adding, setAdding] = useState(false);
  const [all, setAll] = useState(false);
  const own = races.data ?? [];
  // The ones still to come, a few at a time; Show all lists the rest, past ones included.
  const today = todayIso();
  const coming = own.filter((r) => r.event && (r.event.end_date ?? r.event.event_date) >= today);
  const shown = all || own.length <= FIRST ? own : (coming.length ? coming : own.slice(-FIRST)).slice(0, FIRST);
  const going = new Set(own.map((r) => r.event_id));
  const choices = (events.data ?? []).filter((e) => !going.has(e.id));
  const mine = role === "athlete" || athleteId === myId;

  const add = useDbAction({
    tables: ["event_athletes"],
    run: async (eventId: string) => unwrap(await supabase.from("event_athletes").insert({ event_id: eventId, athlete_id: athleteId })),
    success: () => (mine ? "Added the event to your page." : "Added the event."),
    failure: () => "Couldn't add the event",
  });
  const remove = useDbAction({
    tables: ["event_athletes"],
    run: async (eventId: string) => unwrap(await supabase.from("event_athletes").delete().eq("event_id", eventId).eq("athlete_id", athleteId)),
    success: () => (mine ? "Removed the event from your page." : "Removed the event."),
    failure: () => "Couldn't remove the event",
  });

  return (
    <>
      <div className="section-head">
        <h2>
          Events <Count n={own.length} />
        </h2>
        <button type="button" onClick={() => setAdding(!adding)} aria-expanded={adding}>
          {adding ? "Done" : "Add an event"}
        </button>
      </div>
      {adding && (
        <form
          className="inline-add"
          onSubmit={(e) => {
            e.preventDefault();
            if (picked)
              add.mutate(picked, {
                onSuccess: () => {
                  setPicked("");
                  setRound((n) => n + 1);
                },
              });
          }}
        >
          {/* Type to find an event by its name, date or place; the list scrolls. */}
          <SearchSelect
            key={round}
            name="event_id"
            label={<span className="sr-only">Event to add</span>}
            emptyLabel={choices.length ? "Choose an event…" : "No other events yet"}
            options={choices.map((e) => ({ value: e.id, label: e.name, hint: [formatDays(e.event_date, e.end_date), place(e)].filter(Boolean).join(" · ") }))}
            disabled={events.isPending || !choices.length}
            onChange={setPicked}
          />
          <button type="submit" disabled={!picked || add.isPending}>
            Add event
          </button>
          <Link to="/events/new" className="small">
            New event
          </Link>
        </form>
      )}
      {loadingState([races]) ??
        (own.length ? (
          <ul className="race-list">
            {shown.map(
              (r) =>
                r.event && (
                  <li key={r.event_id}>
                    <span className="race-date">{formatDays(r.event.event_date, r.event.end_date)}</span>
                    <Link to={`/events/${r.event_id}`} className="strong">
                      {r.event.name}
                    </Link>
                    <span className="muted">{place(r.event)}</span>
                    <button
                      type="button"
                      className="link-button"
                      aria-label={`Remove ${r.event.name}`}
                      disabled={remove.isPending}
                      onClick={() => remove.mutate(r.event_id)}
                    >
                      Remove
                    </button>
                  </li>
                ),
            )}
          </ul>
        ) : (
          <p className="empty">{mine ? "You haven't added any events yet." : "Not going to any events yet."}</p>
        ))}
      {shown.length < own.length && (
        <button type="button" className="link-button" onClick={() => setAll(true)}>
          Show all {own.length}
        </button>
      )}
    </>
  );
}
