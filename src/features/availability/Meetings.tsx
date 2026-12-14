import { useEffect, useState } from "react";
import { useSignedIn } from "../../auth/AuthProvider";
import { Dialog } from "../../components/Dialog";
import { expectRows, useDbAction } from "../../data/mutations";
import type { Meeting } from "../../data/queries";
import { MEETING_STATUSES, MEETING_TONES } from "../../lib/constants";
import { formValues, orNull } from "../../lib/forms";
import { supabase, unwrap } from "../../lib/supabase";
import { personName } from "../tasks/tasks";
import { SLOT_MINUTES, duration, type Span } from "./availability";

// Meetings (Availability phase 2): an admin or Marketing user proposes a time that suits them and someone else; they
// accepts or declines it here. Either can cancel it once it's confirmed. Emails and calendar invites go out from
// the database (meeting_proposals and its triggers); the database also decides who can do what.

const SLOT_MS = SLOT_MINUTES * 60 * 1000;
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

// Meetings that still hold their time: proposed or confirmed.
export const isLive = (m: Meeting) => m.status === "proposed" || m.status === "accepted";

// Saves this browser's time zone on the admin's profile, once per visit, so their emails show their own times.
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

function usePropose() {
  return useDbAction({
    tables: ["meeting_proposals"],
    run: async ({
      row,
    }: {
      row: {
        proposed_to: string;
        title: string;
        note: string | null;
        starts_at: string;
        ends_at: string;
      };
      name: string;
    }) => unwrap(await supabase.from("meeting_proposals").insert(row).select("id")),
    success: ({ name }) => `Meeting proposed to ${name}. They'll get an email to accept or decline it.`,
    failure: () => "Couldn't propose the meeting",
  });
}

const DONE: Record<string, string> = {
  accepted: "confirmed",
  declined: "declined",
  cancelled: "cancelled",
};
function useAnswer() {
  return useDbAction({
    tables: ["meeting_proposals"],
    run: async ({ meeting, status }: { meeting: Meeting; status: string }) =>
      expectRows(
        unwrap(await supabase.from("meeting_proposals").update({ status }).eq("id", meeting.id).select("id")),
        `"${meeting.title}" wasn't changed. You may not have permission.`,
      ),
    success: ({ meeting, status }) =>
      status === "declined"
        ? `"${meeting.title}" is declined.`
        : `"${meeting.title}" is ${DONE[status]}. You'll both get an email${status === "accepted" ? " with the calendar invite" : ""}.`,
    failure: ({ meeting }) => `Couldn't change "${meeting.title}"`,
  });
}

type Person = { id: string; first_name: string | null; last_name: string | null; email: string | null };

// The form to propose a meeting within a time that works for both.
export function ProposeDialog({ span, other, onClose }: { span: Span; other: Person; onClose: () => void }) {
  const propose = usePropose();
  const starts = Array.from({ length: Math.round((span.end - span.start) / SLOT_MS) }, (_, i) => span.start + i * SLOT_MS);
  const [start, setStart] = useState(starts[0]);
  const lengths = Array.from({ length: Math.min(Math.round((span.end - start) / SLOT_MS), 8) }, (_, i) => (i + 1) * SLOT_MS);
  const [length, setLength] = useState(SLOT_MS);
  const chosenLength = Math.min(length, lengths[lengths.length - 1]);
  const name = personName(other);

  return (
    <Dialog title={`Propose a meeting with ${name}`} onClose={onClose}>
      <form
        className="stack"
        onSubmit={(event) => {
          const v = formValues(event);
          propose.mutate(
            {
              row: {
                proposed_to: other.id,
                title: v.title || "Catch-up",
                note: orNull(v.note),
                starts_at: new Date(start).toISOString(),
                ends_at: new Date(start + chosenLength).toISOString(),
              },
              name,
            },
            { onSuccess: onClose },
          );
        }}
      >
        <p className="muted">{dayLabel(span.start)}</p>
        <label>
          Title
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
        <label>
          Note <span className="muted">(optional)</span>
          <textarea name="note" rows={3} />
        </label>
        <p className="muted small">{name} gets an email and answers here. Once they accept, you both get a calendar invite.</p>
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

// The admin's meetings that haven't ended: requests waiting for them first, then the rest by time.
export function MeetingList({ meetings, users }: { meetings: Meeting[]; users: Person[] }) {
  const { userId } = useSignedIn();
  const answer = useAnswer();
  const [cancelling, setCancelling] = useState<Meeting | null>(null);
  const nameOf = (id: string) => {
    const u = users.find((p) => p.id === id);
    return u ? personName(u) : "Someone";
  };
  const shown = meetings.filter((m) => m.status !== "cancelled" && !(m.status === "declined" && m.proposed_to === userId));
  const waiting = shown.filter((m) => m.status === "proposed" && m.proposed_to === userId);
  const rest = shown.filter((m) => !waiting.includes(m));

  const item = (m: Meeting) => {
    const mine = m.proposed_by === userId;
    const other = nameOf(mine ? m.proposed_to : m.proposed_by);
    return (
      <li key={m.id} className="meeting-item">
        <div className="meeting-head">
          <strong>{m.title}</strong>
          <span className={`status tone-${MEETING_TONES[m.status]}`}>
            {m.status === "proposed" && mine ? `Waiting for ${other}` : MEETING_STATUSES[m.status]}
          </span>
        </div>
        <span>{when(m)}</span>
        <span className="muted">
          {mine ? `With ${other}` : `From ${other}`}
          {m.note ? ` · ${m.note}` : ""}
        </span>
        <div className="meeting-actions">
          {m.status === "proposed" && !mine && (
            <>
              <button type="button" className="primary" disabled={answer.isPending} onClick={() => answer.mutate({ meeting: m, status: "accepted" })}>
                Accept
              </button>
              <button type="button" disabled={answer.isPending} onClick={() => answer.mutate({ meeting: m, status: "declined" })}>
                Decline
              </button>
            </>
          )}
          {((m.status === "proposed" && mine) || m.status === "accepted") && (
            <button type="button" className="link-button" disabled={answer.isPending} onClick={() => setCancelling(m)}>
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
              {nameOf(cancelling.proposed_by === userId ? cancelling.proposed_to : cancelling.proposed_by)} gets an email
              {cancelling.status === "accepted" ? ", and you both get a cancellation to take it out of your calendars." : " saying it's off."}
            </p>
          </div>
          <div className="form-actions">
            <button
              type="button"
              className="danger"
              onClick={() => {
                answer.mutate({ meeting: cancelling, status: "cancelled" });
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
