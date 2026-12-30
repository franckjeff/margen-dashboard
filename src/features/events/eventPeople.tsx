import { useState } from "react";
import { Link } from "react-router";
import { useSignedIn } from "../../auth/AuthProvider";
import { Count, loadingState } from "../../components/ui";
import { useDbAction } from "../../data/mutations";
import { useAthletes, useEventAthletes, useEventGoing, useEvents, type RaceEvent } from "../../data/queries";
import { hasOwnAthletePage } from "../../lib/constants";
import { fullName, place } from "../../lib/format";
import { supabase, unwrap } from "../../lib/supabase";
import { AthleteThumb } from "../athletes/AthleteThumb";
import { Flag, HomeFlag, homeOf, type Home } from "../athletes/athleteFields";

// Who goes to events, and who may see and change it: the list, an event's page and the calendar share these.

export function useEventRights(event?: RaceEvent) {
  const { role, userId } = useSignedIn();
  const manager = role === "admin" || role === "marketing";
  return {
    canEdit: manager || (event?.created_by === userId && (role === "athlete" || role === "dealer")),
    canDelete: role === "admin",
    seesAthletes: manager || role === "athlete",
    managesAthletes: manager,
  };
}

// An athlete as shown on events: all that athletes see of each other.
export type Goer = { id: string; first_name: string; last_name: string; home: Home | null; small_photo_id?: string | null };
export type EventPeople = {
  byId: Map<string, Goer>; // A to Z
  me: { id: string } | undefined; // the user's own athlete, if their account (Athlete or Marketing) is linked to one
  seesGoing: boolean; // whether they see who goes: not dealers, nor an athlete user not linked to an athlete
};

// Every event with who goes to it, as far as the signed-in user may see. Admins and Marketing users read the athletes
// themselves; athletes get names, flags and small photos only (event_going).
export function useEventsWithPeople() {
  const { role, athleteId } = useSignedIn();
  const isAthlete = role === "athlete";
  const manager = role === "admin" || role === "marketing";
  const events = useEvents();
  const athletes = useAthletes();
  const going = useEventGoing(isAthlete);
  const me = isAthlete ? athletes.data?.[0] : hasOwnAthletePage(role, athleteId) ? athletes.data?.find((a) => a.id === athleteId) : undefined;

  const byId = new Map<string, Goer>();
  if (manager) for (const a of athletes.data ?? []) byId.set(a.id, { id: a.id, first_name: a.first_name, last_name: a.last_name, home: homeOf(a), small_photo_id: a.small_photo_id });
  let all = events.data ?? [];
  if (isAthlete) {
    const goingTo = new Map<string, string[]>();
    for (const g of going.data ?? []) {
      byId.set(g.athlete_id, { id: g.athlete_id, first_name: g.first_name, last_name: g.last_name, home: g.home as Home | null, small_photo_id: g.small_photo_id });
      goingTo.set(g.event_id, [...(goingTo.get(g.event_id) ?? []), g.athlete_id]);
    }
    all = all.map((e) => ({ ...e, athleteIds: goingTo.get(e.id) ?? [], attending: goingTo.get(e.id)?.length ?? 0 }));
  }
  const people: EventPeople = { byId, me, seesGoing: manager || Boolean(me) };
  return { all, people, loading: loadingState(isAthlete ? [events, athletes, going] : [events]) };
}

// An athlete's own "I'm going" / "I'm not going", on the list and on an event's page.
export function GoingButtons({ event, athleteId, going }: { event: RaceEvent; athleteId: string; going: boolean }) {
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

// The athletes going: admins and Marketing users add and remove any; an athlete sees everyone by name, flag and small photo,
// and sets only themselves. On an event's page and in the calendar's window.
export function EventAthletes({ event, people }: { event: RaceEvent; people: EventPeople }) {
  const { managesAthletes } = useEventRights(event);
  const going = useEventAthletes(event.id);
  const athletes = useAthletes();
  const [picked, setPicked] = useState("");
  const own = going.data ?? [];
  const goingIds = new Set(own.map((g) => g.athlete_id));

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
    const { me } = people;
    if (!me) {
      return (
        <>
          <h2>Are you going?</h2>
          <p className="empty">Your account isn&apos;t linked to an athlete page yet, so you can&apos;t sign up to events.</p>
        </>
      );
    }
    const names = event.athleteIds.flatMap((id) => people.byId.get(id) ?? []);
    return (
      <>
        <h2>
          Athletes going <Count n={names.length} />
        </h2>
        {names.length ? (
          <ul className="race-list">
            {names.map((a) => (
              <li key={a.id}>
                <AthleteThumb athlete={a} photoId={a.small_photo_id} />
                <Flag home={a.home} />
                <span className="strong">{fullName(a)}</span>
                {a.id === me.id && <span className="muted">You</span>}
              </li>
            ))}
          </ul>
        ) : (
          <p className="empty">No athletes are going yet.</p>
        )}
        <GoingButtons event={event} athleteId={me.id} going={event.athleteIds.includes(me.id)} />
      </>
    );
  }

  const { me } = people;
  const choices = (athletes.data ?? []).filter((a) => !goingIds.has(a.id));
  return (
    <>
      <h2>
        Athletes going {going.data && <Count n={own.length} />}
      </h2>
      {loadingState([going]) ??
        (own.length ? (
          <ul className="race-list">
            {own.map(
              (g) =>
                g.athlete && (
                  <li key={g.athlete_id}>
                    <AthleteThumb athlete={g.athlete} photoId={people.byId.get(g.athlete_id)?.small_photo_id} to={`/athletes/${g.athlete_id}`} />
                    <HomeFlag athlete={g.athlete} />
                    <Link to={`/athletes/${g.athlete_id}`} className="strong">
                      {fullName(g.athlete)}
                    </Link>
                    <span className="muted">{g.athlete_id === me?.id ? "You" : place(g.athlete)}</span>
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
      {me && going.data && (
        <p>
          <GoingButtons event={event} athleteId={me.id} going={goingIds.has(me.id)} />
        </p>
      )}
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
