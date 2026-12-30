import { Link } from "react-router";
import { daysAway } from "../../components/StepLine";
import type { RaceEvent } from "../../data/queries";
import { plural } from "../../lib/format";
import { lastDay, today } from "./eventDates";
import { useEventRights, type EventPeople } from "./eventPeople";

// Under the title of the Events list and calendar: the next event (an athlete's own, if they're going to one), and for
// whoever chooses who goes, how many coming up have nobody.
export function NextEvent({ all, people }: { all: RaceEvent[]; people: EventPeople }) {
  const { managesAthletes } = useEventRights();
  const now = today();
  const coming = all.filter((e) => lastDay(e) >= now).sort((a, b) => a.event_date.localeCompare(b.event_date));
  const { me } = people;
  const mine = me ? coming.filter((e) => e.athleteIds.includes(me.id)) : [];
  const next = mine[0] ?? coming[0];
  if (!next) return <>Nothing coming up.</>;
  const nobody = coming.filter((e) => e.attending === 0).length;
  const when = next.event_date <= now ? "on now" : daysAway(next.event_date).replace(/^[A-Z]/, (l) => l.toLowerCase());
  return (
    <>
      {mine.length ? "Your next event" : "Next"}: <Link to={`/events/${next.id}`}>{next.name}</Link>, {when}.
      {managesAthletes && nobody > 0 && (
        <>
          {" "}
          <Link to="/events?athletes=none">{plural(nobody, "event")} coming up</Link> with nobody going.
        </>
      )}
    </>
  );
}
