import { useEffect, useState } from "react";
import { useSignedIn } from "../../auth/AuthProvider";
import { Dialog } from "../../components/Dialog";
import { Optional, Needed } from "../../components/ui";
import { useDbAction } from "../../data/mutations";
import type { Meeting } from "../../data/queries";
import { MEETING_ANSWERS, MEETING_ANSWER_TONES, MEETING_KINDS } from "../../lib/constants";
import { formValues } from "../../lib/forms";
import { supabase, unwrap } from "../../lib/supabase";
import { personName } from "../tasks/tasks";
import { SLOT_MINUTES, duration, type MeetingKind, type Span } from "./availability";

// Meetings (Availability): an admin or Marketing user proposes a time that suits them and the people they invite, as a
// call or in person. It's on from the start, like a calendar invite: everyone gets the invite, and each person accepts
// or declines it here. The person who proposed it can cancel it. Emails and calendar invites go out from the database
// (propose_meeting, answer_meeting and cancel_meeting), which also decides who can do what.

const SLOT_MS = SLOT_MINUTES * 60 * 1000;
export type Person = { id: string; first_name: string | null; last_name: string | null; email: string | null };

export const dayLabel = (ms: number | Date) =>
  new Date(ms).toLocaleDateString("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
  });
export const timeLabel = (ms: number) =>
  new Date(ms).toLocaleTimeString("en-US", {
    hour: "numeric",
    minute: "2-digit",
  });
const when = (m: Meeting) => {
  const start = Date.parse(m.starts_at);
  const end = Date.parse(m.ends_at);
  return `${dayLabel(start)}, ${timeLabel(start)} – ${timeLabel(end)}`;
};

// "Call or in person", "Call", "In person".
export const waysLabel = (ways: MeetingKind[]) => ways.map((w, i) => (i ? MEETING_KINDS[w].toLowerCase() : MEETING_KINDS[w])).join(" or ");

// Names in a sentence: "Alex", "Alex and Sam", "Alex, Sam and Jo".
export const namesList = (names: string[]) =>
  names.length <= 1 ? (names[0] ?? "") : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;

// The signed-in person's answer to a meeting, or null when they proposed it (or aren't in it).
export const myAnswer = (m: Meeting, userId: string) => m.people.find((p) => p.user_id === userId)?.answer ?? null;

// Meetings that hold the signed-in person's time: ones still on that they proposed or haven't declined.
export const holdsMyTime = (m: Meeting, userId: string) => m.status === "on" && myAnswer(m, userId) !== "declined";

// Saves this browser's time zone on the person's profile, once per visit, so their emails show their own times.
let savedTimeZone = false;
export function useSaveTimeZone() {
  useEffect(() => {
    const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (savedTimeZone || !timeZone) return;
    savedTimeZone = true;
    // Not worth a message if it fails: emails then use the other person's time zone, or UTC. The request is only
    // sent once something waits for its answer, hence then().
    void supabase.rpc("set_my_time_zone", { time_zone: timeZone }).then(() => undefined);
  }, []);
}

// Blank text is sent as "": the database keeps it as empty.
type Proposal = {
  title: string;
  note: string;
  kind: MeetingKind;
  place: string;
  call_link: string;
  starts_at: string;
  ends_at: string;
  people: string[];
};
function usePropose() {
  return useDbAction({
    tables: ["meeting_proposals", "meeting_people"],
    run: async (p: Proposal) => unwrap(await supabase.rpc("propose_meeting", p)),
    success: (p) => `"${p.title}" is booked. Everyone invited gets an email with the calendar invite.`,
    failure: () => "Couldn't propose the meeting",
  });
}

function useAnswer() {
  return useDbAction({
    tables: ["meeting_people"],
    run: async ({ meeting, answer }: { meeting: Meeting; answer: "accepted" | "declined" }) =>
      unwrap(await supabase.rpc("answer_meeting", { meeting_id: meeting.id, answer })),
    success: ({ meeting, answer }) => (answer === "accepted" ? `You're going to "${meeting.title}".` : `You're not going to "${meeting.title}".`),
    failure: ({ meeting }) => `Couldn't answer "${meeting.title}"`,
  });
}

function useCancel() {
  return useDbAction({
    tables: ["meeting_proposals"],
    run: async (meeting: Meeting) => unwrap(await supabase.rpc("cancel_meeting", { meeting_id: meeting.id })),
    success: (meeting) => `"${meeting.title}" is cancelled. Everyone invited gets an email to take it out of their calendar.`,
    failure: (meeting) => `Couldn't cancel "${meeting.title}"`,
  });
}

// The form to propose a meeting within a time that works: how (only the ways everyone free then can meet), where or
// the call link, and who's invited.
export function ProposeDialog({
  span,
  ways,
  people,
  onClose,
}: {
  span: Span;
  ways: MeetingKind[];
  people: Person[];
  onClose: () => void;
}) {
  const propose = usePropose();
  const starts = Array.from({ length: Math.round((span.end - span.start) / SLOT_MS) }, (_, i) => span.start + i * SLOT_MS);
  const [start, setStart] = useState(starts[0]);
  const lengths = Array.from({ length: Math.min(Math.round((span.end - start) / SLOT_MS), 8) }, (_, i) => (i + 1) * SLOT_MS);
  const [length, setLength] = useState(SLOT_MS);
  const [kind, setKind] = useState<MeetingKind>(ways[0] ?? "call");
  const chosenLength = Math.min(length, lengths[lengths.length - 1]);
  const names = people.map(personName);

  return (
    <Dialog title="Propose a meeting" onClose={onClose}>
      <form
        className="stack"
        onSubmit={(event) => {
          const v = formValues(event);
          propose.mutate(
            {
              title: v.title || "Catch-up",
              note: v.note ?? "",
              kind,
              place: kind === "in_person" ? (v.place ?? "") : "",
              call_link: kind === "call" ? (v.call_link ?? "") : "",
              starts_at: new Date(start).toISOString(),
              ends_at: new Date(start + chosenLength).toISOString(),
              people: people.map((p) => p.id),
            },
            { onSuccess: onClose },
          );
        }}
      >
        <p className="muted">
          {dayLabel(span.start)} · with {namesList(names)}
        </p>
        <label>
          <Needed>Title</Needed>
          <input name="title" required autoFocus autoComplete="off" defaultValue="Catch-up" maxLength={200} />
        </label>
        <div className="field-row">
          <label>
            Starts at
            <select value={start} onChange={(e) => setStart(Number(e.target.value))}>
              {starts.map((s) => (
                <option key={s} value={s}>
                  {timeLabel(s)}
                </option>
              ))}
            </select>
          </label>
          <label>
            Length
            <select value={chosenLength} onChange={(e) => setLength(Number(e.target.value))}>
              {lengths.map((l) => (
                <option key={l} value={l}>
                  {duration({ start: 0, end: l })}
                </option>
              ))}
            </select>
          </label>
        </div>
        <fieldset className="kind-choice">
          <legend>How</legend>
          <div className="view-switch" role="group" aria-label="How">
            {(["call", "in_person"] as MeetingKind[]).map((w) => (
              <button
                key={w}
                type="button"
                aria-pressed={kind === w}
                disabled={!ways.includes(w)}
                title={ways.includes(w) ? undefined : `Not everyone is free for ${MEETING_KINDS[w].toLowerCase()} then`}
                onClick={() => setKind(w)}
              >
                <span className={`kind-dot ${w}`} aria-hidden="true" /> {MEETING_KINDS[w]}
              </button>
            ))}
          </div>
        </fieldset>
        {kind === "in_person" ? (
          <label key="place">
            <Optional>Where</Optional>
            <input name="place" maxLength={200} autoComplete="off" placeholder="MARGEN office" />
          </label>
        ) : (
          <label key="call_link">
            <Optional>Call link</Optional>
            <input name="call_link" type="url" maxLength={500} autoComplete="off" placeholder="https://teams.microsoft.com/…" />
          </label>
        )}
        <label>
          <Optional>Note</Optional>
          <textarea name="note" rows={3} />
        </label>
        <p className="muted small">
          It&apos;s booked straight away. {namesList(names)} {people.length === 1 ? "gets" : "get"} an email with the calendar invite and
          can accept or decline it here; you get the invite too.
        </p>
        <div className="form-actions">
          <button type="submit" className="primary" disabled={propose.isPending}>
            Propose
          </button>
          <button type="button" onClick={onClose}>
            Cancel
          </button>
        </div>
      </form>
    </Dialog>
  );
}

// The signed-in person's meetings that haven't ended: those waiting for their answer first, then the rest by time.
export function MeetingList({ meetings, users }: { meetings: Meeting[]; users: Person[] }) {
  const { userId } = useSignedIn();
  const answer = useAnswer();
  const cancel = useCancel();
  const [cancelling, setCancelling] = useState<Meeting | null>(null);
  const nameOf = (id: string) => {
    const u = users.find((p) => p.id === id);
    return u ? personName(u) : "Someone";
  };
  const shown = meetings.filter((m) => m.status === "on");
  const waiting = shown.filter((m) => myAnswer(m, userId) === "invited");
  const rest = shown.filter((m) => !waiting.includes(m));
  const busy = answer.isPending || cancel.isPending;

  const item = (m: Meeting) => {
    const mine = m.proposed_by === userId;
    const mineAnswer = myAnswer(m, userId);
    const where = m.kind === "in_person" ? m.place : m.call_link;
    return (
      <li key={m.id} className="meeting-item">
        <div className="meeting-head">
          <strong>{m.title}</strong>
          <span className="meeting-kind">
            <span className={`kind-dot ${m.kind}`} aria-hidden="true" /> {MEETING_KINDS[m.kind] ?? m.kind}
          </span>
        </div>
        <span>{when(m)}</span>
        {where &&
          (m.kind === "call" && /^https?:\/\//i.test(where) ? (
            <a href={where} target="_blank" rel="noreferrer" className="meeting-where">
              Join the call
            </a>
          ) : (
            <span className="meeting-where">{where}</span>
          ))}
        <span className="muted">
          {mine ? "You proposed it" : `From ${nameOf(m.proposed_by)}`}
          {m.note ? ` · ${m.note}` : ""}
        </span>
        <ul className="meeting-people" aria-label="Who's invited">
          {m.people.map((p) => (
            <li key={p.user_id}>
              {p.user_id === userId ? "You" : nameOf(p.user_id)}{" "}
              <span className={`status tone-${MEETING_ANSWER_TONES[p.answer]}`}>{MEETING_ANSWERS[p.answer]}</span>
            </li>
          ))}
        </ul>
        <div className="meeting-actions">
          {mineAnswer && mineAnswer !== "accepted" && (
            <button type="button" className={mineAnswer === "invited" ? "primary" : undefined} disabled={busy} onClick={() => answer.mutate({ meeting: m, answer: "accepted" })}>
              {mineAnswer === "declined" ? "I can go after all" : "Accept"}
            </button>
          )}
          {mineAnswer && mineAnswer !== "declined" && (
            <button type="button" disabled={busy} onClick={() => answer.mutate({ meeting: m, answer: "declined" })}>
              {mineAnswer === "accepted" ? "I can't go" : "Decline"}
            </button>
          )}
          {mine && (
            <button type="button" className="link-button" disabled={busy} onClick={() => setCancelling(m)}>
              Cancel meeting
            </button>
          )}
        </div>
      </li>
    );
  };

  return (
    <section className="card section availability-meetings">
      <h2>Meetings</h2>
      {cancelling && (
        // Its own window: the shared "Are you sure?" one offers OK and Cancel, which reads wrong here.
        <Dialog title={`Cancel "${cancelling.title}"?`} onClose={() => setCancelling(null)}>
          <div className="confirm-text">
            <p>
              {namesList(cancelling.people.map((p) => nameOf(p.user_id)))} {cancelling.people.length === 1 ? "gets" : "get"} an email, with a
              cancellation to take it out of their calendars.
            </p>
          </div>
          <div className="form-actions">
            <button
              type="button"
              className="danger"
              onClick={() => {
                cancel.mutate(cancelling);
                setCancelling(null);
              }}
            >
              Cancel meeting
            </button>
            <button type="button" data-autofocus onClick={() => setCancelling(null)}>
              Keep it
            </button>
          </div>
        </Dialog>
      )}
      {shown.length === 0 ? (
        <p className="empty">No meetings coming up. Propose one from the times that work.</p>
      ) : (
        <>
          {waiting.length > 0 && (
            <>
              <h3>Waiting for your answer</h3>
              <ul className="meeting-list">{waiting.map(item)}</ul>
            </>
          )}
          {rest.length > 0 && (
            <>
              {waiting.length > 0 && <h3>Coming up</h3>}
              <ul className="meeting-list">{rest.map(item)}</ul>
            </>
          )}
        </>
      )}
    </section>
  );
}
