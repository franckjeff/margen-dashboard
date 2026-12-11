import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { useSignedIn } from "../../auth/AuthProvider";
import { loadingState } from "../../components/ui";
import { useDbAction } from "../../data/mutations";
import { useAvailability, useMeetings, useUsers, type Meeting } from "../../data/queries";
import { supabase, unwrap } from "../../lib/supabase";
import { useUiState } from "../../lib/uiState";
import { personName } from "../tasks/tasks";
import {
  DAY_START_HOUR,
  SLOTS_PER_DAY,
  addDays,
  coveredSlots,
  duration,
  slotsToSpans,
  timesThatWork,
  weekSlots,
  weekStart,
  type Span,
} from "./availability";
import { MeetingList, ProposeDialog, dayLabel, isLive, timeLabel, useSaveTimeZone } from "./Meetings";

// Availability: each admin marks when they're free this week and the two after on a week grid (drag to paint, drag
// over free times to clear them), and sees the times that suit them and one other admin. Each person's
// times are saved for the whole week at once (set_my_availability); the database lets them change only theirs.

const hourLabel = (hour: number) => new Date(2000, 0, 1, hour).toLocaleTimeString("en-US", { hour: "numeric" });

// The weeks on the switch, by how many weeks from now.
type Week = 0 | 1 | 2;
const WEEKS: Record<Week, string> = { 0: "This week", 1: "Next week", 2: "Week after" };

type Cell = { day: number; slot: number };
type Drag = { adding: boolean; from: Cell; to: Cell };

// The cells a drag covers: every day and slot between where it started and where it is now.
const inDrag = (drag: Drag, day: number, slot: number) =>
  day >= Math.min(drag.from.day, drag.to.day) &&
  day <= Math.max(drag.from.day, drag.to.day) &&
  slot >= Math.min(drag.from.slot, drag.to.slot) &&
  slot <= Math.max(drag.from.slot, drag.to.slot);

// The time now, moved on every minute, so past half hours grey out as the day goes on.
function useNow() {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 60_000);
    return () => window.clearInterval(timer);
  }, []);
  return now;
}

function useSaveWeek() {
  return useDbAction({
    tables: ["availability_blocks"],
    run: async ({ from, to, slots }: { from: Date; to: Date; slots: Set<number> }) =>
      unwrap(
        await supabase.rpc("set_my_availability", {
          from_time: from.toISOString(),
          to_time: to.toISOString(),
          blocks: slotsToSpans(slots).map((s) => ({ starts_at: new Date(s.start).toISOString(), ends_at: new Date(s.end).toISOString() })),
        }),
      ),
    success: () => null,
    failure: () => "Couldn't save your free times",
  });
}

export function AvailabilityPage() {
  const { userId } = useSignedIn();
  const [week, setWeek] = useUiState<Week>("availabilityWeek", 0);
  const [chosen, setChosen] = useUiState<string>("availabilityWith", "");
  const now = useNow();
  const monday = weekStart(week, new Date(now));
  const nextMonday = addDays(monday, 7);
  const blocks = useAvailability(monday, nextMonday);
  const users = useUsers();
  const meetings = useMeetings();
  const save = useSaveWeek();
  const [proposing, setProposing] = useState<Span | null>(null);
  useSaveTimeZone();
  const [draft, setDraft] = useState<Set<number> | null>(null);
  const [drag, setDrag] = useState<Drag | null>(null);
  const dragRef = useRef<Drag | null>(null);

  const slots = weekSlots(monday);
  const allSlots = slots.flat();
  const spansOf = (id: string) =>
    (blocks.data ?? []).filter((b) => b.user_id === id).map((b): Span => ({ start: Date.parse(b.starts_at), end: Date.parse(b.ends_at) }));

  // The other admins who can sign in. The one to compare with: the chosen one, else the first with free times this week.
  const others = (users.data ?? []).filter((u) => u.role === "admin" && !u.disabled_at && u.id !== userId);
  const withFreeTimes = others.find((u) => blocks.data?.some((b) => b.user_id === u.id));
  const other = others.find((u) => u.id === chosen) ?? withFreeTimes ?? others[0];

  const saved = coveredSlots(spansOf(userId), allSlots);
  const mine = draft ?? saved;
  const theirs = other ? coveredSlots(spansOf(other.id), allSlots) : new Set<number>();
  const shown = (start: number, day: number, slot: number) =>
    drag && inDrag(drag, day, slot) && start >= now ? drag.adding : mine.has(start);
  // Meetings still on (proposed or confirmed) hold their time: it's not offered again.
  const live = (meetings.data ?? []).filter(isLive);
  const meetingAt = (start: number): Meeting | undefined =>
    live.find((m) => Date.parse(m.starts_at) <= start && start < Date.parse(m.ends_at));
  const busy = live.map((m): Span => ({ start: Date.parse(m.starts_at), end: Date.parse(m.ends_at) }));
  const matches = other ? timesThatWork(slotsToSpans(mine), spansOf(other.id), now, busy) : [];
  const meetingsThisWeek = allSlots.some((s) => meetingAt(s));

  // Saves the week with the drag applied. Past slots never change.
  const commit = (done: Drag) => {
    const next = new Set(mine);
    slots.forEach((daySlots, day) =>
      daySlots.forEach((start, slot) => {
        if (start < now || !inDrag(done, day, slot)) return;
        if (done.adding) next.add(start);
        else next.delete(start);
      }),
    );
    // Nothing to save when the drag only covered past half hours, or changed nothing.
    if (next.size === mine.size && [...next].every((s) => mine.has(s))) return;
    setDraft(next);
    save.mutate({ from: monday, to: nextMonday, slots: next }, { onSettled: () => setDraft(null) });
  };

  const startDrag = (e: PointerEvent<HTMLButtonElement>, cell: Cell, start: number) => {
    if (e.button !== 0) return;
    e.preventDefault();
    // Lets the pointer move over other cells on touch screens too.
    e.currentTarget.releasePointerCapture?.(e.pointerId);
    // A drag can start on a past half hour: it marks the later ones it reaches as free.
    const next = { adding: start < now || !mine.has(start), from: cell, to: cell };
    dragRef.current = next;
    setDrag(next);
  };

  const moveDrag = (e: PointerEvent<HTMLDivElement>) => {
    const current = dragRef.current;
    if (!current) return;
    const el = document.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLElement>("[data-slot]");
    if (!el) return;
    const to = { day: Number(el.dataset.day), slot: Number(el.dataset.slot) };
    if (to.day === current.to.day && to.slot === current.to.slot) return;
    dragRef.current = { ...current, to };
    setDrag(dragRef.current);
  };

  useEffect(() => {
    if (!drag) return;
    const end = (keep: boolean) => () => {
      const done = dragRef.current;
      dragRef.current = null;
      setDrag(null);
      if (keep && done) commit(done);
    };
    const finish = end(true);
    const cancel = end(false);
    window.addEventListener("pointerup", finish);
    window.addEventListener("pointercancel", cancel);
    return () => {
      window.removeEventListener("pointerup", finish);
      window.removeEventListener("pointercancel", cancel);
    };
  });

  // Enter or Space on a cell switches just that half hour.
  const keyToggle = (e: KeyboardEvent<HTMLButtonElement>, cell: Cell) => {
    if (e.key !== "Enter" && e.key !== " ") return;
    e.preventDefault();
    commit({ adding: !mine.has(slots[cell.day][cell.slot]), from: cell, to: cell });
  };

  const waiting = loadingState([blocks, users, meetings]);
  const days = Array.from({ length: 7 }, (_, d) => addDays(monday, d));
  const otherName = other ? personName(other) : "";

  return (
    <>
      <div className="page-head">
        <h1>Availability</h1>
        <div className="view-switch" role="group" aria-label="Week">
          {([0, 1, 2] as const).map((w) => (
            <button key={w} type="button" aria-pressed={week === w} onClick={() => setWeek(w)}>
              {WEEKS[w]}
            </button>
          ))}
        </div>
        {others.length > 0 && (
          <select className="filter" aria-label="Compare with" value={other?.id ?? ""} onChange={(e) => setChosen(e.target.value)}>
            {others.map((u) => (
              <option key={u.id} value={u.id}>
                With {personName(u)}
              </option>
            ))}
          </select>
        )}
      </div>
      {waiting ?? (
        <div className="availability titles-outside">
          <section className="card section">
            <div className="section-title">
              <h2>
                {dayLabel(monday)} – {dayLabel(addDays(monday, 6))}
              </h2>
              {save.isPending && <span className="muted">Saving…</span>}
            </div>
            <p className="muted availability-help">Drag across the grid to mark when you're free. Drag over your free times to clear them. Greyed-out times have passed and can't change.</p>
            <ul className="availability-legend" aria-label="Legend">
              <li>
                <span className="swatch mine" /> You're free
              </li>
              {other && (
                <>
                  <li>
                    <span className="swatch theirs" /> {otherName} is free
                  </li>
                  <li>
                    <span className="swatch both" /> Both free
                  </li>
                </>
              )}
              {meetingsThisWeek && (
                <>
                  <li>
                    <span className="swatch meeting" /> Meeting
                  </li>
                  <li>
                    <span className="swatch pending" /> Waiting for an answer
                  </li>
                </>
              )}
            </ul>
            <div className="availability-scroll">
              <div className="availability-grid" onPointerMove={moveDrag} role="grid" aria-label="Your free times">
                <div className="corner" />
                {days.map((day) => (
                  <div key={day.getTime()} className="day-head" role="columnheader">
                    {day.toLocaleDateString("en-US", { weekday: "short" })}
                    <span>{day.toLocaleDateString("en-US", { month: "short", day: "numeric" })}</span>
                  </div>
                ))}
                {Array.from({ length: SLOTS_PER_DAY }, (_, slot) => (
                  <div key={slot} className="slot-row" role="row">
                    <div className="hour" aria-hidden="true">
                      {slot % 2 === 0 ? hourLabel(DAY_START_HOUR + slot / 2) : ""}
                    </div>
                    {days.map((day, d) => {
                      const start = slots[d][slot];
                      const free = shown(start, d, slot);
                      const theyAre = theirs.has(start);
                      const past = start < now;
                      const meeting = meetingAt(start);
                      const tone = free && theyAre ? "both" : free ? "mine" : theyAre ? "theirs" : "";
                      const booked = meeting ? (meeting.status === "accepted" ? " meeting" : " pending") : "";
                      return (
                        <button
                          key={d}
                          type="button"
                          role="gridcell"
                          className={`slot ${tone}${booked}${past ? " past" : ""}${slot % 2 ? " half" : ""}`}
                          data-day={d}
                          data-slot={slot}
                          aria-pressed={free}
                          aria-disabled={past || undefined}
                          aria-label={`${dayLabel(day)} ${timeLabel(start)}${free ? ", you're free" : ""}${theyAre ? `, ${otherName} is free` : ""}${meeting ? `, meeting: ${meeting.title}` : ""}`}
                          onPointerDown={(e) => startDrag(e, { day: d, slot }, start)}
                          onKeyDown={(e) => !past && keyToggle(e, { day: d, slot })}
                        />
                      );
                    })}
                  </div>
                ))}
              </div>
            </div>
          </section>
          <div className="availability-side titles-outside">
            {proposing && other && <ProposeDialog span={proposing} other={other} onClose={() => setProposing(null)} />}
            <section className="card section availability-matches">
              <h2>Times that work</h2>
              {!other ? (
                <p className="empty">When another admin marks their free times, the times that suit you both show here.</p>
              ) : matches.length === 0 ? (
                <p className="empty">
                  No times yet when you and {otherName} are both free{week === 0 ? " for the rest of this week" : ` in the week of ${dayLabel(monday)}`}.
                </p>
              ) : (
                <ul className="match-list">
                  {matches.map((m) => (
                    <li key={m.start}>
                      <strong>{dayLabel(new Date(m.start))}</strong>
                      <span>
                        {timeLabel(m.start)} – {timeLabel(m.end)}
                      </span>
                      <span className="muted">{duration(m)}</span>
                      <button type="button" className="small" onClick={() => setProposing(m)}>
                        Propose
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </section>
            <MeetingList meetings={meetings.data ?? []} users={users.data ?? []} />
          </div>
        </div>
      )}
    </>
  );
}
