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
