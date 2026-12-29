import { useRef, useState } from "react";
import { Link } from "react-router";
import { NotesSection } from "../notes/NotesSection";
import { optionTitle, PostText, slidesOf } from "./PostPage";
import { AskForChanges, PostMoves, PostStatus, Reactions, useChoose } from "./PostActions";
import { PostPreview } from "./PostPreview";
import { hongKongToday, inDays, notReady, timeOf, undecided, weekdayDay } from "./social";
import { useSocialAccess } from "./socialActions";
import { CATEGORIES, POST_TYPES } from "../../lib/constants";
import type { SocialPost, SocialSlot } from "../../data/queries";

// The posts waiting for approval, soonest first. Options for the same slot sit side by side.
export function SocialReview({ slots }: { slots: SocialSlot[] }) {
  const waiting = slots.filter((s) => s.posts.some((p) => p.status === "pending"));
  if (!waiting.length) return <p className="empty">Nothing is waiting for approval.</p>;
  return (
    <>
      {waiting.map((s) => (
        <ReviewSlot key={s.id} slot={s} />
      ))}
    </>
  );
}

function ReviewSlot({ slot }: { slot: SocialSlot }) {
  const { canDecide } = useSocialAccess();
  const { choose, busy } = useChoose();
  const [winners, setWinners] = useState<string[]>([]);
  const [tab, setTab] = useState(0);
  const row = useRef<HTMLDivElement>(null);
  const pending = slot.posts.filter((p) => p.status === "pending");
  const several = slot.posts.filter((p) => undecided(p.status)).length > 1;
  const chosen = pending.filter((p) => winners.includes(p.id));
  const others = slot.posts.filter((p) => p.status !== "pending" && p.status !== "not_selected");
  return (
    <section className="review-slot">
      <h2>
        {weekdayDay(slot.post_date)}
        {slot.post_time && `, ${timeOf(slot.post_time)} Hong Kong time`} <span className="muted">· {inDays(slot.post_date, hongKongToday())}</span>
      </h2>
      {others.length > 0 && (
        <p className="muted small">
          Also in this slot:{" "}
          {others.map((p, i) => (
            <span key={p.id}>
              {i > 0 && ", "}
              <Link to={`/social/${p.id}`}>
                {p.option}: {p.title}
              </Link>{" "}
              <PostStatus status={p.status} />
            </span>
          ))}
        </p>
      )}
      {/* On a phone the options are one swipe apart, with their letters above. */}
      {pending.length > 1 && (
        <div className="view-switch review-tabs" role="group" aria-label="Go to option">
          {pending.map((p, i) => (
            <button key={p.id} type="button" aria-pressed={tab === i} onClick={() => row.current?.children[i].scrollIntoView({ behavior: "smooth", inline: "start", block: "nearest" })}>
              {p.option}
            </button>
          ))}
        </div>
      )}
      <div
        className="review-options"
        ref={row}
        onScroll={(e) => {
          const card = (e.currentTarget.firstElementChild as HTMLElement | null)?.offsetWidth ?? 1;
          setTab(Math.min(pending.length - 1, Math.round(e.currentTarget.scrollLeft / card)));
        }}
      >
        {pending.map((p) => (
          <ReviewCard
            key={p.id}
            post={p}
            several={several}
            picked={canDecide && several ? { on: winners.includes(p.id), set: (on) => setWinners((w) => (on ? [...w, p.id] : w.filter((x) => x !== p.id))) } : null}
          />
        ))}
      </div>
      {canDecide && several && (
        <p className="review-choose">
          <button type="button" className="primary" disabled={!chosen.length || busy} onClick={() => void choose(chosen)}>
            {chosen.length ? `Choose ${chosen.map((p) => p.option).join(" and ")}` : "Tick the winner, or winners"}
          </button>
        </p>
      )}
    </section>
  );
}

function ReviewCard({ post, several, picked }: { post: SocialPost; several: boolean; picked: { on: boolean; set: (on: boolean) => void } | null }) {
  const [notes, setNotes] = useState(false);
  const problem = notReady(post);
  return (
    <article className="card review-card" aria-label={optionTitle(post)}>
      <h3>
        <Link to={`/social/${post.id}`}>{optionTitle(post)}</Link>
      </h3>
      <p className="muted small">
        {POST_TYPES[post.type]} · {CATEGORIES[post.category]}
        {post.created_by_name && ` · by ${post.created_by_name}`}
      </p>
      <PostPreview slides={slidesOf(post)} ratio={post.ratio} title={post.title} />
      <PostText post={post} />
      <div className="post-buttons">
        <Reactions post={post} />
        {several ? (
          <>
            {picked &&
              (problem ? (
                <p className="muted small">Before approving: {problem}</p>
              ) : (
                <label className="check">
                  <input type="checkbox" checked={picked.on} onChange={(e) => picked.set(e.target.checked)} /> Winner
                </label>
              ))}
            {picked && <AskForChanges post={post} />}
          </>
        ) : (
          <PostMoves post={post} />
        )}
        <button type="button" aria-expanded={notes} onClick={() => setNotes(!notes)}>
          {notes ? "Hide notes" : "Notes"}
        </button>
      </div>
      {notes && <NotesSection subject={{ social_post_id: post.id }} placeholder="Comment on this post" />}
    </article>
  );
}
