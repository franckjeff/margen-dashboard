import { Link } from "react-router";
import { useSignedIn } from "../../auth/AuthProvider";
import { loadingState } from "../../components/ui";
import { useMeetingPeople, useMeetings, type RaceEvent } from "../../data/queries";
import { MEETING_KINDS, visiblePages } from "../../lib/constants";
import { place, plural } from "../../lib/format";
import { myAnswer, namesList, timeLabel } from "../availability/Meetings";
import { lastDay, today } from "../events/eventDates";
import { useEventsWithPeople, type EventPeople } from "../events/eventPeople";
import { localDay, personName } from "../tasks/tasks";
import { DashSection } from "./Section";

// The next few days: the meetings this person proposed or is going to, and the races, in date order.

const SHOWN = 5;
const MEETINGS = 3;

export function ComingUp() {
  const { role } = useSignedIn();
  return visiblePages(role).some((p) => p.name === "events") ? <WithEvents /> : <Days events={[]} />;
}

function WithEvents() {
  const { all, people, loading } = useEventsWithPeople();
  const now = today();
  return <Days events={all.filter((e) => lastDay(e) >= now)} people={people} loading={loading} />;
}

type Coming = { key: string; day: string; at: string; title: string; to?: string; about: string };

function eventAbout(e: RaceEvent, people?: EventPeople) {
  const me = people?.me;
  const going = me && e.athleteIds.includes(me.id) ? "you're going" : people?.seesGoing && (e.attending ? `${plural(e.attending, "athlete")} going` : "nobody going yet");
  return ["Race", place(e), going].filter(Boolean).join(", ");
}

function Days({ events, people, loading }: { events: RaceEvent[]; people?: EventPeople; loading?: ReturnType<typeof loadingState> }) {
  const { role, userId } = useSignedIn();
  const pages = visiblePages(role).map((p) => p.name);
  const meets = pages.includes("availability");
  const meetings = useMeetings(meets);
  const users = useMeetingPeople(meets);
  const waiting = loading ?? (meets ? loadingState([meetings, users]) : null);
  const nameOf = (id: string) => {
    const u = users.data?.find((p) => p.id === id);
    return u ? personName(u) : "Someone";
  };

  const agreed: Coming[] = (meetings.data ?? [])
    .filter((m) => m.status === "on" && (m.proposed_by === userId || myAnswer(m, userId) === "accepted"))
    .slice(0, MEETINGS)
    .map((m) => {
      const start = Date.parse(m.starts_at);
      const others = namesList([m.proposed_by, ...m.people.map((p) => p.user_id)].filter((id) => id !== userId).map(nameOf));
      return {
        key: m.id,
        day: localDay(new Date(start)),
        at: m.starts_at,
        title: m.title,
        about: `${MEETING_KINDS[m.kind] ?? "Meeting"} with ${others}, ${timeLabel(start)} – ${timeLabel(Date.parse(m.ends_at))}`,
      };
    });
  // An athlete's own races first in line for the places left, then everyone's.
  const mine = (e: RaceEvent) => Boolean(people?.me && e.athleteIds.includes(people.me.id));
  const races: Coming[] = [...events.filter(mine), ...events.filter((e) => !mine(e))]
    .slice(0, SHOWN - agreed.length)
    .map((e) => ({ key: e.id, day: e.event_date, at: "", title: e.name, to: `/events/${e.id}`, about: eventAbout(e, people) }));
  const rows = [...agreed, ...races].sort((a, b) => a.day.localeCompare(b.day) || a.at.localeCompare(b.at));

  return (
    <DashSection title="Coming up" side={meets && <Link to="/availability">Availability</Link>}>
      {waiting ??
        (rows.length ? (
          <ul>
            {rows.map((r) => {
              const date = new Date(`${r.day}T00:00:00`);
              return (
                <li key={r.key} className="dash-row dash-day">
                  <time dateTime={r.day}>
                    <strong>{date.getDate()}</strong> {date.toLocaleDateString(undefined, { month: "short" })}
                  </time>
                  <div>
                    {r.to ? <Link to={r.to}>{r.title}</Link> : <strong>{r.title}</strong>}
                    <p className="muted small">{r.about}</p>
                  </div>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="empty">Nothing coming up.{meets && " Find a time that suits you and someone else on Availability."}</p>
        ))}
      {pages.includes("events") && (
        <Link to="/events" className="dash-more">
          All events
        </Link>
      )}
    </DashSection>
  );
}
