// The Availability grid's time maths: weeks, half-hour slots, and the times two people are both free.
// Everything is in the viewer's own time zone; the database stores moments, so time zones line up.

export const DAY_START_HOUR = 7;
export const DAY_END_HOUR = 21;
export const SLOT_MINUTES = 30;
export const SLOTS_PER_DAY = ((DAY_END_HOUR - DAY_START_HOUR) * 60) / SLOT_MINUTES;
const SLOT_MS = SLOT_MINUTES * 60 * 1000;

// A span of time, in milliseconds since 1970.
export type Span = { start: number; end: number };

export const addDays = (date: Date, days: number) => new Date(date.getFullYear(), date.getMonth(), date.getDate() + days);

// Midnight on the Monday of this week (offset 0) or a later one.
export function weekStart(offset = 0, now = new Date()) {
  const daysSinceMonday = (now.getDay() + 6) % 7;
  return addDays(now, 7 * offset - daysSinceMonday);
}

// When slot number `slot` (0 = 7:00) starts on `day`.
export const slotStart = (day: Date, slot: number) =>
  new Date(day.getFullYear(), day.getMonth(), day.getDate(), DAY_START_HOUR, slot * SLOT_MINUTES).getTime();

// The start of every slot in a week, by day (Monday first) then slot.
export function weekSlots(monday: Date) {
  return Array.from({ length: 7 }, (_, d) => Array.from({ length: SLOTS_PER_DAY }, (_, s) => slotStart(addDays(monday, d), s)));
}

// Sorts spans and joins those that overlap or touch.
export function mergeSpans(spans: Span[]) {
  const merged: Span[] = [];
  for (const span of [...spans].sort((a, b) => a.start - b.start)) {
    const last = merged[merged.length - 1];
    if (last && span.start <= last.end) last.end = Math.max(last.end, span.end);
    else merged.push({ ...span });
  }
  return merged;
}

// The times both lists of spans cover.
export function overlap(a: Span[], b: Span[]) {
  const both: Span[] = [];
  const x = mergeSpans(a);
  const y = mergeSpans(b);
  let i = 0;
  let j = 0;
  while (i < x.length && j < y.length) {
    const start = Math.max(x[i].start, y[j].start);
    const end = Math.min(x[i].end, y[j].end);
    if (start < end) both.push({ start, end });
    if (x[i].end < y[j].end) i++;
    else j++;
  }
  return both;
}

// The parts of spans that busy times don't cover.
export function withoutSpans(spans: Span[], busy: Span[]) {
  const taken = mergeSpans(busy);
  return mergeSpans(spans).flatMap((span) => {
    const left: Span[] = [];
    let start = span.start;
    for (const b of taken) {
      if (b.end <= start || b.start >= span.end) continue;
      if (b.start > start) left.push({ start, end: b.start });
      start = Math.max(start, b.end);
    }
    if (start < span.end) left.push({ start, end: span.end });
    return left;
  });
}

// The slot starts that spans cover completely.
export function coveredSlots(spans: Span[], slots: number[]) {
  const merged = mergeSpans(spans);
  return new Set(slots.filter((s) => merged.some((m) => m.start <= s && s + SLOT_MS <= m.end)));
}

// Chosen slots as spans, consecutive slots joined into one.
export const slotsToSpans = (slots: Iterable<number>) => mergeSpans([...slots].map((s) => ({ start: s, end: s + SLOT_MS })));

// The times that work for both, from `now` on, at least one slot long, leaving out busy times (meetings).
export function timesThatWork(a: Span[], b: Span[], now = Date.now(), busy: Span[] = []) {
  return withoutSpans(overlap(a, b), busy)
    .map((s) => ({ start: Math.max(s.start, now), end: s.end }))
    .filter((s) => s.end - s.start >= SLOT_MS);
}

// "1 h 30", "45 min", "2 h".
export function duration(span: Span) {
  const minutes = Math.round((span.end - span.start) / 60000);
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (!hours) return `${rest} min`;
  return rest ? `${hours} h ${String(rest).padStart(2, "0")}` : `${hours} h`;
}

// How someone can meet in a half hour: by call, in person, or either way. A meeting is a call or in person.
export type FreeKind = "call" | "in_person" | "either";
export type MeetingKind = "call" | "in_person";
export const MEETING_WAYS: MeetingKind[] = ["call", "in_person"];
export const waysOf = (kind: FreeKind | undefined): MeetingKind[] => (!kind ? [] : kind === "either" ? MEETING_WAYS : [kind]);

// Each half hour a person's free times cover completely, with how they can meet then. Where free times of both
// kinds cover it, they can meet either way.
export function kindBySlot(blocks: (Span & { kind: string })[], slots: number[]) {
  const bySlot = new Map<number, FreeKind>();
  for (const kind of ["call", "in_person", "either"] as FreeKind[]) {
    for (const slot of coveredSlots(blocks.filter((b) => b.kind === kind), slots)) {
      const had = bySlot.get(slot);
      bySlot.set(slot, had && had !== kind ? "either" : kind);
    }
  }
  return bySlot;
}

// Free half hours as free times to save: consecutive half hours of the same kind joined into one.
export function slotsToBlocks(bySlot: Map<number, FreeKind>) {
  return (["call", "in_person", "either"] as FreeKind[]).flatMap((kind) =>
    slotsToSpans([...bySlot].filter(([, k]) => k === kind).map(([s]) => s)).map((span) => ({ ...span, kind })),
  );
}

// A time that works for a meeting: the ways everyone free then can meet, and who isn't free (by their place in the
// list of people; empty when everyone is).
export type GroupTime = Span & { ways: MeetingKind[]; missing: number[] };

// The times that work for everyone in `people` (each a person's kindBySlot), from `now` on, leaving out busy times:
// half hours when they're all free and share a way to meet. When there are none and there are three people or more,
// the times when all but one are free instead, naming who can't.
export function groupTimes(people: Map<number, FreeKind>[], slots: number[], now = Date.now(), busy: Span[] = []): GroupTime[] {
  const open = [...slots].sort((a, b) => a - b).filter((s) => s + SLOT_MS > now && !busy.some((b) => b.start < s + SLOT_MS && s < b.end));
  const runs = (allowMissing: boolean) => {
    const found: GroupTime[] = [];
    for (const s of open) {
      const missing = people.flatMap((p, i) => (p.has(s) ? [] : [i]));
      if (missing.length > (allowMissing ? 1 : 0) || (allowMissing && missing.length === 0)) continue;
      const ways = MEETING_WAYS.filter((w) => people.every((p, i) => missing.includes(i) || waysOf(p.get(s)).includes(w)));
      if (!ways.length) continue;
      const last = found[found.length - 1];
      if (last && last.end === s && last.ways.join() === ways.join() && last.missing.join() === missing.join()) last.end = s + SLOT_MS;
      else found.push({ start: s, end: s + SLOT_MS, ways, missing });
    }
    return found.map((t) => ({ ...t, start: Math.max(t.start, now) })).filter((t) => t.end - t.start >= SLOT_MS);
  };
  const everyone = runs(false);
  return everyone.length || people.length < 3 ? everyone : runs(true);
}
