import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type SyntheticEvent } from "react";
import { createPortal } from "react-dom";
import { formatDay } from "../lib/format";

// A date picked from a calendar, the way Asana does it: the cell shows the date ("Dec 8"), or a calendar icon when
// there's none; clicking it opens a month calendar under it. Picking a day saves it and closes the calendar;
// "Today" and "Clear" are at the bottom. Arrow keys move between days, Page Up and Page Down between months,
// Escape closes it. Dates are days ("2026-12-08"), with no time zone.

const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const parse = (day: string) => new Date(`${day}T00:00:00`);
export const todayIso = () => iso(new Date());

export function addDays(day: string, n: number) {
  const d = parse(day);
  d.setDate(d.getDate() + n);
  return iso(d);
}

// The same day of another month, or that month's last day when it's shorter (Jan 31 + 1 month = Feb 28).
export function addMonths(day: string, n: number) {
  const d = parse(day);
  const target = new Date(d.getFullYear(), d.getMonth() + n, 1);
  const last = new Date(target.getFullYear(), target.getMonth() + 1, 0).getDate();
  return iso(new Date(target.getFullYear(), target.getMonth(), Math.min(d.getDate(), last)));
}

const monthOf = (day: string) => `${day.slice(0, 7)}-01`;

// The days shown for a month: whole weeks, Sunday first, starting with the week of the 1st.
export function monthGrid(month: string) {
  const first = parse(monthOf(month));
  const days = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
  const cells = Math.ceil((first.getDay() + days) / 7) * 7;
  return Array.from({ length: cells }, (_, i) => iso(new Date(first.getFullYear(), first.getMonth(), 1 - first.getDay() + i)));
}

// "Dec 8", with the year only when it isn't this year's.
export function shortDay(day: string, today = new Date()) {
  const d = parse(day);
  return d.toLocaleDateString(undefined, { month: "short", day: "numeric", ...(d.getFullYear() !== today.getFullYear() && { year: "numeric" }) });
}

const WEEKDAYS = Array.from({ length: 7 }, (_, i) => new Date(2026, 10, 1 + i).toLocaleDateString(undefined, { weekday: "narrow" }));

export const CalendarIcon = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
    <rect x="3.5" y="5" width="17" height="15.5" rx="1" />
    <path d="M3.5 10h17M8 3v4M16 3v4" />
  </svg>
);

export function DatePicker({
  value,
  onChange,
  label,
  disabled = false,
  markPast = false,
}: {
  value: string | null;
  onChange: (day: string | null) => void;
  // What the date is, e.g. "Estimated shipping date of 2026_1_CLUB": the button's and the calendar's name.
  label: string;
  disabled?: boolean;
  // Shows a date that has passed in red, like an overdue task.
  markPast?: boolean;
}) {
  // The button the calendar opened from, while it's open.
  const [anchor, setAnchor] = useState<HTMLButtonElement | null>(null);
  const past = markPast && value !== null && value < todayIso();
  const close = () => {
    anchor?.focus();
    setAnchor(null);
  };
  return (
    <>
      <button
        type="button"
        className={`date-trigger${value ? "" : " empty"}${past ? " past" : ""}`}
        aria-label={`${label}: ${value ? formatDay(value) : "not set"}`}
        aria-haspopup="dialog"
        aria-expanded={Boolean(anchor)}
        disabled={disabled}
        onClick={(event) => setAnchor(anchor ? null : event.currentTarget)}
      >
        {value ? shortDay(value) : <CalendarIcon />}
      </button>
      {anchor && (
        <Calendar
          anchor={anchor}
          value={value}
          label={label}
          close={close}
          choose={(day) => {
            close();
            if (day !== value) onChange(day);
          }}
        />
      )}
    </>
  );
}

function Calendar({
  anchor,
  value,
  label,
  close,
  choose,
}: {
  anchor: HTMLElement;
  value: string | null;
  label: string;
  close: () => void;
  choose: (day: string | null) => void;
}) {
  const today = todayIso();
  const [focused, setFocused] = useState(value ?? today);
  const [month, setMonth] = useState(monthOf(value ?? today));
  const panel = useRef<HTMLDivElement>(null);
  const [position, setPosition] = useState<{ top: number; left: number } | null>(null);

  // Under the date, or above it when there's no room below; kept in view, and following it when the page scrolls.
  useLayoutEffect(() => {
    const place = () => {
      const r = anchor.getBoundingClientRect();
      const width = panel.current?.offsetWidth ?? 260;
      const height = panel.current?.offsetHeight ?? 320;
      const below = r.bottom + 4;
      const top = below + height > window.innerHeight - 8 && r.top - height - 4 > 8 ? r.top - height - 4 : below;
      setPosition({ top, left: Math.max(8, Math.min(r.left, window.innerWidth - width - 8)) });
    };
    place();
    window.addEventListener("scroll", place, true);
    window.addEventListener("resize", place);
    return () => {
      window.removeEventListener("scroll", place, true);
      window.removeEventListener("resize", place);
    };
  }, [anchor]);

  // A click anywhere else closes it, without picking anything.
  useEffect(() => {
    const down = (event: MouseEvent) => {
      const target = event.target as Node;
      if (!panel.current?.contains(target) && !anchor.contains(target)) close();
    };
    document.addEventListener("mousedown", down);
    return () => document.removeEventListener("mousedown", down);
  }, [anchor, close]);

  // The keyboard focus follows the focused day.
  useEffect(() => {
    panel.current?.querySelector<HTMLButtonElement>(`[data-day="${focused}"]`)?.focus();
  }, [focused, month]);

  const move = (day: string) => {
    setFocused(day);
    if (monthOf(day) !== month) setMonth(monthOf(day));
  };
  const showMonth = (n: number) => {
    const next = addMonths(month, n);
    setMonth(next);
    setFocused(addMonths(focused, n));
  };

  const onKeyDown = (event: KeyboardEvent) => {
    const steps: Record<string, () => string> = {
      ArrowLeft: () => addDays(focused, -1),
      ArrowRight: () => addDays(focused, 1),
      ArrowUp: () => addDays(focused, -7),
      ArrowDown: () => addDays(focused, 7),
      PageUp: () => addMonths(focused, -1),
      PageDown: () => addMonths(focused, 1),
    };
    if (event.key === "Escape") {
      event.preventDefault();
      close();
    } else if (steps[event.key] && (event.target as HTMLElement).dataset.day) {
      event.preventDefault();
      move(steps[event.key]());
    }
  };

  // Clicks inside stay inside: the calendar sits in a list row that would otherwise select or open the record.
  const keep = (event: SyntheticEvent) => event.stopPropagation();
  const title = parse(month).toLocaleDateString(undefined, { month: "long", year: "numeric" });
  const days = monthGrid(month);

  return createPortal(
    <div
      ref={panel}
      className="date-calendar"
      role="dialog"
      aria-label={label}
      style={position ? { top: position.top, left: position.left } : { visibility: "hidden" }}
      onKeyDown={onKeyDown}
      onClick={keep}
      onMouseDown={keep}
      onDoubleClick={keep}
    >
      <div className="date-calendar-head">
        <button type="button" className="ghost" aria-label="Previous month" onClick={() => showMonth(-1)}>
          ‹
        </button>
        <strong aria-live="polite">{title}</strong>
        <button type="button" className="ghost" aria-label="Next month" onClick={() => showMonth(1)}>
          ›
        </button>
      </div>
      <div className="date-calendar-grid" role="grid" aria-label={title}>
        {WEEKDAYS.map((d, i) => (
          <span key={i} className="date-weekday" aria-hidden="true">
            {d}
          </span>
        ))}
        {days.map((day) => (
          <button
            key={day}
            type="button"
            data-day={day}
            tabIndex={day === focused ? 0 : -1}
            className={[
              "date-day",
              monthOf(day) !== month && "outside",
              day === today && "today",
              day === value && "selected",
            ]
              .filter(Boolean)
              .join(" ")}
            aria-label={formatDay(day)}
            aria-pressed={day === value}
            aria-current={day === today ? "date" : undefined}
            onClick={() => choose(day)}
          >
            {Number(day.slice(8))}
          </button>
        ))}
      </div>
      <div className="date-calendar-foot">
        <button type="button" className="ghost small" onClick={() => choose(today)}>
          Today
        </button>
        {value && (
          <button type="button" className="ghost small" onClick={() => choose(null)}>
            Clear
          </button>
        )}
      </div>
    </div>,
    document.body,
  );
}
