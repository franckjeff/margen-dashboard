import { useQuery } from "@tanstack/react-query";
import type { Tables } from "../lib/database.types";
import { supabase, unwrap } from "../lib/supabase";
import { keys } from "./keys";
import { ATHLETE_PERSON, type AthletePerson, allRows, withPerson } from "./shared";

// Athletes, the events they go to, and their history.

// Their profile photo's files: the full one and the small copy for lists (see the athlete_photos migration).
type AthletePhotos = { photo_id?: string | null; small_photo_id?: string | null };
export type Athlete = Tables<"athletes"> & AthletePerson & AthletePhotos;

const byAthleteName = (a: Pick<Athlete, "first_name" | "last_name">, b: Pick<Athlete, "first_name" | "last_name">) =>
  `${a.last_name} ${a.first_name}`.localeCompare(`${b.last_name} ${b.first_name}`);

// A race. attending counts the athletes going that the signed-in user may see (an athlete sees only themselves).
// attending: how many athletes are going; athleteIds: which (only those the user may see: none for a club or dealer,
// just themselves for an athlete).
export type RaceEvent = Tables<"events"> & { attending: number; athleteIds: string[] };
export type EventAthlete = { event_id: string; athlete_id: string; athlete: Pick<Athlete, "id" | "first_name" | "last_name" | "state" | "country"> | null };
export type AthleteRace = { event_id: string; event: Pick<RaceEvent, "id" | "name" | "event_date" | "end_date" | "state" | "country"> | null };

export type AthleteEvent = Pick<Tables<"athlete_events">, "id" | "athlete_id" | "action" | "changed_at" | "changed_by_name"> & {
  changes: Record<string, { from?: unknown; to?: unknown }>;
  author: { email: string | null } | null;
};

export function useAthletes() {
  return useQuery({
    queryKey: keys.athletes,
    queryFn: async (): Promise<Athlete[]> =>
      (
        await allRows((from, to) =>
          supabase.from("athletes").select(`*, contact:contacts(${ATHLETE_PERSON}), photos:files(id, photo_size)`).order("id").range(from, to),
        )
      )
        .map(({ photos, ...a }) => {
          const photo = (size: string) => photos.find((p) => p.photo_size === size)?.id ?? null;
          return { ...withPerson(a), photo_id: photo("full"), small_photo_id: photo("small") };
        })
        .sort(byAthleteName),
  });
}

// Every event (race), soonest first.
export function useEvents() {
  return useQuery({
    queryKey: keys.events,
    queryFn: async (): Promise<RaceEvent[]> =>
      (await allRows((from, to) => supabase.from("events").select("*, going:event_athletes(athlete_id)").order("event_date").order("name").order("id").range(from, to))).map(({ going, ...e }) => ({
        ...e,
        attending: going.length,
        athleteIds: going.map((g) => g.athlete_id),
      })),
  });
}

// The athletes going to an event (admins and Marketing users; an athlete sees only themselves).
export function useEventAthletes(eventId: string) {
  return useQuery({
    queryKey: [...keys.eventAthletes, "event", eventId],
    queryFn: async (): Promise<EventAthlete[]> =>
      unwrap(
        await supabase
          .from("event_athletes")
          .select("event_id, athlete_id, athlete:athletes(id, contact:contacts(first_name, last_name, state, country))")
          .eq("event_id", eventId),
      )
        .map(({ athlete, ...g }) => ({ ...g, athlete: athlete && withPerson(athlete) }))
        .sort((a, b) => (a.athlete && b.athlete ? byAthleteName(a.athlete, b.athlete) : 0)),
  });
}

// Everyone going to every event, by name, home flag and small photo only: what athletes see of each other. Nobody else gets any.
export type EventGoing = { event_id: string; athlete_id: string; first_name: string; last_name: string; home: string | null; small_photo_id?: string | null };

export function useEventGoing(enabled: boolean) {
  return useQuery({
    queryKey: [...keys.eventAthletes, "going"],
    enabled,
    queryFn: async (): Promise<EventGoing[]> => allRows((from, to) => supabase.rpc("event_going").order("event_id").order("athlete_id").range(from, to)),
  });
}

// The events an athlete goes to, soonest first.
export function useAthleteRaces(athleteId: string) {
  return useQuery({
    queryKey: [...keys.eventAthletes, "athlete", athleteId],
    queryFn: async (): Promise<AthleteRace[]> =>
      unwrap(
        await supabase.from("event_athletes").select("event_id, event:events(id, name, event_date, end_date, state, country)").eq("athlete_id", athleteId),
      ).sort((a, b) => (a.event?.event_date ?? "").localeCompare(b.event?.event_date ?? "")),
  });
}

// Every change to an athlete, newest first (admins and Marketing users).
export function useAthleteHistory(athleteId: string) {
  return useQuery({
    queryKey: keys.athleteHistory(athleteId),
    queryFn: async (): Promise<AthleteEvent[]> =>
      unwrap(
        await supabase
          .from("athlete_events")
          .select("id, athlete_id, action, changes, changed_at, changed_by_name, author:profiles(email)")
          .eq("athlete_id", athleteId)
          .order("changed_at", { ascending: false }),
      ) as unknown as AthleteEvent[],
  });
}
