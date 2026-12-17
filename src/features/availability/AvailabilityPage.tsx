import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { useSignedIn } from "../../auth/AuthProvider";
import { loadingState } from "../../components/ui";
import { useDbAction } from "../../data/mutations";
import { useAvailability, useMeetingPeople, useMeetings, type Meeting } from "../../data/queries";
import { FREE_KINDS } from "../../lib/constants";
import { supabase, unwrap } from "../../lib/supabase";
import { useUiState } from "../../lib/uiState";
import { personName } from "../tasks/tasks";
import {
  DAY_START_HOUR,
  SLOTS_PER_DAY,
  addDays,
  duration,
  groupTimes,
  kindBySlot,
  slotsToBlocks,
  waysOf,
  weekSlots,
  weekStart,
  type FreeKind,
  type GroupTime,
  type Span,
} from "./availability";
import { MeetingList, ProposeDialog, dayLabel, holdsMyTime, myAnswer, namesList, timeLabel, useSaveTimeZone, waysLabel } from "./Meetings";

// Availability: each admin or Marketing user marks when they're free this week and the two after on a week grid, for a
// call, in person, or either (pick the kind, then drag to paint; drag over free times of that kind to clear them). They
// choose who to meet, one person or several, and see the times that suit them all. Each person's times are saved for
// the whole week at once (set_my_availability); the database lets them change only theirs.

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
    run: async ({ from, to, bySlot }: { from: Date; to: Date; bySlot: Map<number, FreeKind> }) =>
      unwrap(
        await supabase.rpc("set_my_availability", {
          from_time: from.toISOString(),
          to_time: to.toISOString(),
          blocks: slotsToBlocks(bySlot).map((b) => ({
            starts_at: new Date(b.start).toISOString(),
            ends_at: new Date(b.end).toISOString(),
            kind: b.kind,
          })),
        }),
      ),
    success: () => null,
    failure: () => "Couldn't save your free times",
  });
}

const PAINT_KINDS: FreeKind[] = ["call", "in_person", "either"];
// "You're free for a call", "… in person", "… either way".
const FREE_HOW: Record<FreeKind, string> = { call: "for a call", in_person: "in person", either: "either way" };

// "Alex Hunter" → "AH"; a name-less person goes by their email's first letter.
const initials = (p: { first_name: string | null; last_name: string | null; email: string | null }) =>
  ([p.first_name, p.last_name].map((n) => n?.trim()[0] ?? "").join("") || p.email?.[0] || "?").toUpperCase();
// The most initials one half hour shows; the rest are counted, e.g. "+2".
const SHOWN_INITIALS = 3;

export function AvailabilityPage() {
  const { userId } = useSignedIn();
  const [week, setWeek] = useUiState<Week>("availabilityWeek", 0);
  const [paint, setPaint] = useUiState<FreeKind>("availabilityKind", "either");
  const [chosenIds, setChosenIds] = useUiState<string[]>("availabilityPeople", []);
  const now = useNow();
  const monday = weekStart(week, new Date(now));
  const nextMonday = addDays(monday, 7);
  const blocks = useAvailability(monday, nextMonday);
  const users = useMeetingPeople();
  const meetings = useMeetings();
  const save = useSaveWeek();
  const [proposing, setProposing] = useState<GroupTime | null>(null);
  useSaveTimeZone();
  const [draft, setDraft] = useState<Map<number, FreeKind> | null>(null);
  const [drag, setDrag] = useState<Drag | null>(null);
  const dragRef = useRef<Drag | null>(null);

  const slots = weekSlots(monday);
  const allSlots = slots.flat();
  const kindsOf = (id: string) =>
    kindBySlot(
      (blocks.data ?? [])
        .filter((b) => b.user_id === id)
        .map((b) => ({ start: Date.parse(b.starts_at), end: Date.parse(b.ends_at), kind: b.kind })),
      allSlots,
    );

  // The other admins and Marketing users who can sign in, and the ones chosen to meet.
  const others = (users.data ?? []).filter((u) => u.id !== userId);
  const chosen = others.filter((u) => chosenIds.includes(u.id));
  const notChosen = others.filter((u) => !chosenIds.includes(u.id));
  const add = (ids: string[]) => setChosenIds((was) => [...new Set([...was, ...ids])]);
  const remove = (id: string) => setChosenIds((was) => was.filter((x) => x !== id));

  const mine = draft ?? kindsOf(userId);
  const theirs = chosen.map((u) => kindsOf(u.id));
  const shown = (start: number, day: number, slot: number): FreeKind | undefined =>
    drag && inDrag(drag, day, slot) && start >= now ? (drag.adding ? paint : undefined) : mine.get(start);
  // Meetings still holding the signed-in person's time aren't offered again.
  const live = (meetings.data ?? []).filter((m) => holdsMyTime(m, userId));
  const meetingAt = (start: number): Meeting | undefined =>
    live.find((m) => Date.parse(m.starts_at) <= start && start < Date.parse(m.ends_at));
  const busy = live.map((m): Span => ({ start: Date.parse(m.starts_at), end: Date.parse(m.ends_at) }));
  const times = chosen.length ? groupTimes([mine, ...theirs], allSlots, now, busy) : [];
  const meetingsThisWeek = allSlots.some((s) => meetingAt(s));

  // Saves the week with the drag applied. Past slots never change.
  const commit = (done: Drag) => {
    const next = new Map(mine);
    slots.forEach((daySlots, day) =>
      daySlots.forEach((start, slot) => {
        if (start < now || !inDrag(done, day, slot)) return;
        if (done.adding) next.set(start, paint);
        else next.delete(start);
      }),
    );
    // Nothing to save when the drag only covered past half hours, or changed nothing.
    if (next.size === mine.size && [...next].every(([s, k]) => mine.get(s) === k)) return;
    setDraft(next);
    save.mutate({ from: monday, to: nextMonday, bySlot: next }, { onSettled: () => setDraft(null) });
  };

  const startDrag = (e: PointerEvent<HTMLButtonElement>, cell: Cell, start: number) => {
    if (e.button !== 0) return;
    e.preventDefault();
    // Lets the pointer move over other cells on touch screens too.
    e.currentTarget.releasePointerCapture?.(e.pointerId);
    // A drag that starts on a free time of the kind being marked clears; anywhere else it marks that kind. It can
    // start on a past half hour: it changes the later ones it reaches.
    const next = { adding: start < now || mine.get(start) !== paint, from: cell, to: cell };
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
    commit({ adding: mine.get(slots[cell.day][cell.slot]) !== paint, from: cell, to: cell });
  };

  const waiting = loadingState([blocks, users, meetings]);
  const days = Array.from({ length: 7 }, (_, d) => addDays(monday, d));
  // Who isn't free in a time that works, by their place in [me, ...chosen].
  const nameOf = (i: number) => (i === 0 ? "you" : personName(chosen[i - 1]));
  // The "All …" shortcuts in Add people, one per kind of account that has any.
  const groups = (
    [
      ["admin", "All admins"],
      ["marketing", "All Marketing"],
      ["designer", "All Designers"],
      ["dealer", "All Dealers"],
    ] as const
  )
    .map(([role, label]) => ({ role, label, ids: notChosen.filter((u) => u.role === role).map((u) => u.id) }))
    .filter((g) => g.ids.length > 0);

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
            <div className="availability-tools">
              <div>
                <span className="tool-label" id="mark-as">
                  Mark your free times as
                </span>
                <div className="view-switch" role="group" aria-labelledby="mark-as">
                  {PAINT_KINDS.map((k) => (
                    <button key={k} type="button" aria-pressed={paint === k} onClick={() => setPaint(k)}>
                      <span className={`kind-dot ${k}`} aria-hidden="true" /> {FREE_KINDS[k]}
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <span className="tool-label" id="meet-with">
                  Meet with
                </span>
                <div className="person-chips" aria-labelledby="meet-with">
                  {chosen.map((u) => (
                    <span key={u.id} className="person-chip">
                      {personName(u)}
                      <button type="button" className="icon-btn" aria-label={`Remove ${personName(u)}`} onClick={() => remove(u.id)}>
                        ×
                      </button>
                    </span>
                  ))}
                  {notChosen.length > 0 && (
                    <select
                      className="filter"
                      aria-label="Add people"
                      value=""
                      onChange={(e) => {
                        const v = e.target.value;
                        const group = groups.find((g) => `all-${g.role}` === v);
                        add(v === "all" ? notChosen.map((u) => u.id) : group ? group.ids : [v]);
                      }}
                    >
                      <option value="">{chosen.length ? "Add people…" : "Choose people…"}</option>
                      <optgroup label="Groups">
                        <option value="all">Everyone</option>
                        {groups.map((g) => (
                          <option key={g.role} value={`all-${g.role}`}>
                            {g.label}
                          </option>
                        ))}
                      </optgroup>
                      <optgroup label="People">
                        {notChosen.map((u) => (
                          <option key={u.id} value={u.id}>
                            {personName(u)}
                          </option>
                        ))}
                      </optgroup>
                    </select>
                  )}
                </div>
              </div>
            </div>
            <p className="muted availability-help">
              Pick a kind, then drag across the grid to mark when you&apos;re free. Drag over free times of that kind to clear them. Greyed-out
              times have passed and can&apos;t change.
            </p>
            <ul className="availability-legend" aria-label="Legend">
              {PAINT_KINDS.map((k) => (
                <li key={k}>
                  <span className={`swatch free-${k}`} /> Free {FREE_HOW[k]}
                </li>
              ))}
              {chosen.length > 0 && (
                <>
                  <li>
                    <span className="who-free">
                      <span className="free-call">AH</span>
                    </span>{" "}
                    Who&apos;s free, coloured by how
                  </li>
                  <li>
                    <span className="swatch all" /> Everyone free
                  </li>
                </>
              )}
              {meetingsThisWeek && (
                <>
                  <li>
                    <span className="swatch meeting" /> Meeting
                  </li>
                  <li>
                    <span className="swatch pending" /> Waiting for your answer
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
                      const kind = shown(start, d, slot);
                      // The people chosen who are free then, and how they can meet.
                      const whoFree = chosen.flatMap((u, i) => {
                        const k = theirs[i].get(start);
                        return k ? [{ u, k }] : [];
                      });
                      const freeThere = whoFree.length;
                      const all =
                        !!kind &&
                        chosen.length > 0 &&
                        freeThere === chosen.length &&
                        waysOf(kind).some((w) => theirs.every((t) => waysOf(t.get(start)).includes(w)));
                      const past = start < now;
                      const meeting = meetingAt(start);
                      const booked = meeting ? (myAnswer(meeting, userId) === "invited" ? " pending" : " meeting") : "";
                      return (
                        <button
                          key={d}
                          type="button"
                          role="gridcell"
                          className={`slot${kind ? ` free-${kind}` : ""}${all ? " all" : ""}${booked}${past ? " past" : ""}${slot % 2 ? " half" : ""}`}
                          data-day={d}
                          data-slot={slot}
                          aria-pressed={!!kind}
                          aria-disabled={past || undefined}
                          aria-label={`${dayLabel(day)} ${timeLabel(start)}${kind ? `, you're free ${FREE_HOW[kind]}` : ""}${whoFree.map(({ u, k }) => `, ${personName(u)} free ${FREE_HOW[k]}`).join("")}${meeting ? `, meeting: ${meeting.title}` : ""}`}
                          onPointerDown={(e) => startDrag(e, { day: d, slot }, start)}
                          onKeyDown={(e) => !past && keyToggle(e, { day: d, slot })}
                        >
                          {freeThere > 0 && !meeting && (
                            <span className="who-free" aria-hidden="true">
                              {whoFree.slice(0, freeThere > SHOWN_INITIALS ? SHOWN_INITIALS - 1 : SHOWN_INITIALS).map(({ u, k }) => (
                                <span key={u.id} className={`free-${k}`}>
                                  {initials(u)}
                                </span>
                              ))}
                              {freeThere > SHOWN_INITIALS && <span className="more">+{freeThere - SHOWN_INITIALS + 1}</span>}
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                ))}
              </div>
            </div>
          </section>
          <div className="availability-side titles-outside">
            {proposing && <ProposeDialog span={proposing} ways={proposing.ways} people={chosen} onClose={() => setProposing(null)} />}
            <section className="card section availability-matches">
              <h2>Times that work</h2>
              {chosen.length === 0 ? (
                <p className="empty">Choose who to meet, one person or several, and the times that suit you all show here.</p>
              ) : times.length === 0 ? (
                <p className="empty">
                  No times yet when you and {namesList(chosen.map(personName))} are all free
                  {week === 0 ? " for the rest of this week" : ` in the week of ${dayLabel(monday)}`}.
                </p>
              ) : (
                <ul className="match-list">
                  {times.map((t) => (
                    <li key={t.start}>
                      <strong>{dayLabel(new Date(t.start))}</strong>
                      <span>
                        {timeLabel(t.start)} – {timeLabel(t.end)}
                      </span>
                      <span className="muted">{duration(t)}</span>
                      <button type="button" className="small" onClick={() => setProposing(t)}>
                        Propose
                      </button>
                      <span className="match-ways">
                        {t.ways.map((w) => (
                          <span key={w} className={`kind-dot ${w}`} aria-hidden="true" />
                        ))}{" "}
                        {waysLabel(t.ways)} · {t.missing.length ? `everyone but ${namesList(t.missing.map(nameOf))}` : chosen.length > 1 ? "everyone free" : "both free"}
                      </span>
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
