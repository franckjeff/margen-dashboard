import { useState, useSyncExternalStore } from "react";
import { Link, useNavigate } from "react-router";
import { Dialog } from "../../components/Dialog";
import type { RaceEvent, SocialSlot } from "../../data/queries";
import { plural } from "../../lib/format";
import { isOn, weeksOf } from "../events/calendarLayout";
import { PostStatus } from "./PostActions";
import { SlideImage } from "./PostPreview";
import { hongKongToday, leading, monthLater, timeOf } from "./social";
import { useSocialAccess } from "./socialActions";
import { POST_STATUSES } from "../../lib/constants";

const longMonth = (month: string) => new Date(`${month}-01T00:00:00`).toLocaleDateString(undefined, { year: "numeric", month: "long" });
const longDay = (day: string) => new Date(`${day}T00:00:00`).toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" });
// Monday to Sunday: February 1, 2027 is a Monday.
const WEEKDAYS = [1, 2, 3, 4, 5, 6, 7].map((d) => new Date(2027, 1, d).toLocaleDateString(undefined, { weekday: "short" }));
// How many events and slots a day shows before "+N more".
const PER_DAY = 3;

const PHONE = "(max-width: 760px)";
const subscribe = (changed: () => void) => {
  const media = window.matchMedia?.(PHONE);
  media?.addEventListener("change", changed);
  return () => media?.removeEventListener("change", changed);
};
export const usePhone = () => useSyncExternalStore(subscribe, () => window.matchMedia?.(PHONE).matches ?? false);

type Props = {
  slots: SocialSlot[];
  events: RaceEvent[];
  month: string | null;
  onMonth: (month: string) => void;
  showEvents: boolean;
  onShowEvents: (on: boolean) => void;
};

// A month of posts, Monday to Sunday, with the days' events above them.
export function SocialCalendar({ slots, events, month: asked, onMonth, showEvents, onShowEvents }: Props) {
  const today = hongKongToday();
  const month = asked && /^\d{4}-(0[1-9]|1[0-2])$/.test(asked) ? asked : today.slice(0, 7);
  const phone = usePhone();
  const { canEdit } = useSocialAccess();
  const navigate = useNavigate();
  const [open, setOpen] = useState<string | null>(null);
  const eventsOn = (day: string) => (showEvents ? events.filter((e) => isOn(e, day)) : []);
  const slotsOn = (day: string) => slots.filter((s) => s.post_date === day);
  const count = slots.filter((s) => s.post_date.startsWith(month)).length;
  const go = (to: string) => {
    setOpen(null);
    onMonth(to);
  };
  const dayBody = (day: string) => (
    <div className="social-day-list">
      {eventsOn(day).map((e) => (
        <EventLine key={e.id} event={e} />
      ))}
      {slotsOn(day).map((s) => (
        <SlotEntry key={s.id} slot={s} />
      ))}
      {!eventsOn(day).length && !slotsOn(day).length && <p className="muted">Nothing planned.</p>}
      {canEdit && (
        <Link to={`/social/new?date=${day}`} className="button">
          Add a post
        </Link>
      )}
    </div>
  );

  return (
    <>
      <div className="cal-head social-head">
        <button type="button" onClick={() => go(monthLater(month, -1))}>
          Previous
        </button>
        <h2 aria-live="polite">
          {longMonth(month)} · {plural(count, "post")}
        </h2>
        <button type="button" onClick={() => go(monthLater(month, 1))}>
          Next
        </button>
        <button type="button" onClick={() => go("")}>
          Today
        </button>
        <label className="check">
          <input type="checkbox" checked={showEvents} onChange={(e) => onShowEvents(e.target.checked)} /> Events
        </label>
      </div>
      <div className={`social-month${phone ? " compact" : ""}`}>
        <div className="cal-weekdays" aria-hidden="true">
          {WEEKDAYS.map((d) => (
            <span key={d}>{phone ? d.slice(0, 1) : d}</span>
          ))}
        </div>
        {weeksOf(month).map((week) => (
          <div key={week[0]} className="social-week">
            {week.map((day) => {
              const outside = !day.startsWith(month);
              const cls = ["social-day", outside && "outside", day === today && "today", open === day && "open"].filter(Boolean).join(" ");
              if (outside)
                return (
                  <div key={day} className={cls} aria-hidden="true">
                    <time dateTime={day}>{Number(day.slice(8))}</time>
                  </div>
                );
              const dayEvents = eventsOn(day);
              const daySlots = slotsOn(day);
              if (phone)
                return (
                  <button
                    key={day}
                    type="button"
                    className={cls}
                    aria-pressed={open === day}
                    aria-label={`${longDay(day)}: ${plural(daySlots.length, "post")}${dayEvents.length ? `, ${plural(dayEvents.length, "event")}` : ""}`}
                    onClick={() => setOpen(open === day ? null : day)}
                  >
                    <time dateTime={day}>{Number(day.slice(8))}</time>
                    {daySlots.length > 0 && <b>{daySlots.length}</b>}
                    {dayEvents.length > 0 && <i aria-hidden="true" />}
                  </button>
                );
              // Posts come before events when there isn't room for all.
              const room = Math.max(0, PER_DAY - Math.min(daySlots.length, PER_DAY));
              const more = dayEvents.length + daySlots.length - Math.min(dayEvents.length, room) - Math.min(daySlots.length, PER_DAY);
              return (
                <div
                  key={day}
                  className={cls}
                  role="group"
                  aria-label={longDay(day)}
                  aria-current={day === today ? "date" : undefined}
                  // Only the empty part of the day starts a post; the + button does the same by keyboard.
                  onClick={(e) => canEdit && e.target === e.currentTarget && navigate(`/social/new?date=${day}`)}
                >
                  <span className="social-day-head">
                    <time dateTime={day}>{Number(day.slice(8))}</time>
                    {day === today && <span className="cal-today">Today</span>}
                    {canEdit && (
                      <Link to={`/social/new?date=${day}`} className="social-add" aria-label={`Add a post on ${longDay(day)}`}>
                        +
                      </Link>
                    )}
                  </span>
                  {dayEvents.slice(0, room).map((e) => (
                    <EventLine key={e.id} event={e} />
                  ))}
                  {daySlots.slice(0, PER_DAY).map((s) => (
                    <SlotEntry key={s.id} slot={s} />
                  ))}
                  {more > 0 && (
                    <button type="button" className="cal-more" aria-label={`${more} more on ${longDay(day)}: show them all`} onClick={() => setOpen(day)}>
                      +{more} more
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        ))}
      </div>
      {open &&
        (phone ? (
          <section className="social-open-day" aria-live="polite">
            <h3>{longDay(open)}</h3>
            {dayBody(open)}
          </section>
        ) : (
          <Dialog title={longDay(open)} onClose={() => setOpen(null)}>
            {dayBody(open)}
          </Dialog>
        ))}
    </>
  );
}

const EventLine = ({ event }: { event: RaceEvent }) => (
  <Link to={`/events/${event.id}`} className="social-event" title={event.name}>
    <span className="sr-only">Event: </span>
    {event.name}
  </Link>
);

// A slot: its picture, time, title and status; its options count as one.
function SlotEntry({ slot }: { slot: SocialSlot }) {
  const post = leading(slot.posts);
  const n = slot.posts.length;
  const time = timeOf(slot.post_time);
  return (
    <Link
      to={`/social/${post.id}`}
      className={`social-entry is-${post.status}`}
      title={post.title}
      aria-label={[time && `${time} Hong Kong time`, post.title, POST_STATUSES[post.status], n > 1 && `${n} options`].filter(Boolean).join(", ")}
    >
      <span className="social-thumb">{post.files[0] && <SlideImage slide={{ key: post.files[0].id, id: post.files[0].id, name: "" }} alt="" />}</span>
      <span className="social-entry-text">
        <span className="social-entry-title">
          {time && <b>{time} </b>}
          {post.title}
        </span>
        <span className="social-entry-meta">
          <PostStatus status={post.status} />
          {n > 1 && <span className="small">{n} options</span>}
        </span>
      </span>
    </Link>
  );
}
