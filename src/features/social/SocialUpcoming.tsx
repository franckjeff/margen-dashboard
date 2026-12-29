import { Link } from "react-router";
import { PostStatus } from "./PostActions";
import { SlideImage } from "./PostPreview";
import { hongKongToday, inDays, timeOf, weekdayDay } from "./social";
import { CATEGORIES, POST_TYPES } from "../../lib/constants";
import type { SocialSlot } from "../../data/queries";

// Posts from today on, by day, soonest first; Show past puts the older ones above them.
export function SocialUpcoming({ slots, filtered, past, onPast }: { slots: SocialSlot[]; filtered: boolean; past: boolean; onPast: (on: boolean) => void }) {
  const today = hongKongToday();
  const shown = slots.filter((s) => past || s.post_date >= today);
  const days = [...new Set(shown.map((s) => s.post_date))];
  return (
    <>
      <label className="check social-past">
        <input type="checkbox" checked={past} onChange={(e) => onPast(e.target.checked)} /> Show past
      </label>
      {!days.length && <p className="empty">{filtered ? "No posts match the filters." : "No posts planned yet."}</p>}
      {days.map((day) => (
        <section key={day} className="social-upcoming">
          <h2>
            {weekdayDay(day)} <span className="muted">· {inDays(day, today)}</span>
          </h2>
          <ul>
            {shown
              .filter((s) => s.post_date === day)
              .flatMap((s) => s.posts)
              .map((p) => (
                <li key={p.id}>
                  <Link to={`/social/${p.id}`} className="social-row">
                    <span className="social-thumb">{p.files[0] && <SlideImage slide={{ key: p.files[0].id, id: p.files[0].id, name: "" }} alt="" />}</span>
                    <span className="social-row-title">
                      <strong>{p.title}</strong>
                      <span className="muted small">
                        {[timeOf(p.slot.post_time) && `${timeOf(p.slot.post_time)} Hong Kong time`, POST_TYPES[p.type], CATEGORIES[p.category], (p.slot.posts.length > 1 || p.option !== "A") && `Option ${p.option}`]
                          .filter(Boolean)
                          .join(" · ")}
                      </span>
                    </span>
                    <PostStatus status={p.status} />
                  </Link>
                </li>
              ))}
          </ul>
        </section>
      ))}
    </>
  );
}
