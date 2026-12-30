import type { ReactNode } from "react";
import { Link, useSearchParams } from "react-router";
import { StepLine } from "../../components/StepLine";
import { BackLink, DateTime, Missing, QueryGate } from "../../components/ui";
import { useEvents, useSocialSlots, type SocialPost } from "../../data/queries";
import { useUiState } from "../../lib/uiState";
import { NotesSection } from "../notes/NotesSection";
import { PostForm } from "./PostForm";
import { PostMoves, PostingTools, PostStatus, PostTools, Reactions } from "./PostActions";
import { PostPreview } from "./PostPreview";
import { PostHistory } from "./PostHistory";
import { postSteps } from "./postSteps";
import { hongKongToday, inDays, timeOf, weekdayDay } from "./social";
import { useSocialAccess } from "./socialActions";
import { CATEGORIES, POST_TYPES } from "../../lib/constants";

export const SOCIAL_VIEW = "socialView";

export const slidesOf = (post: SocialPost) => post.files.map((f) => ({ key: f.id, id: f.id, name: f.name }));
export const optionTitle = (post: SocialPost) => (post.slot.posts.length > 1 ? `Option ${post.option}: ${post.title}` : post.title);

export function PostPage({ id, editing = false }: { id: string; editing?: boolean }) {
  const slots = useSocialSlots();
  const events = useEvents();
  const [params] = useSearchParams();
  const [view] = useUiState(SOCIAL_VIEW, "/social");
  if (id === "new")
    return (
      <QueryGate queries={[events]}>
        {() => (
          <>
            <BackLink to={view}>Social calendar</BackLink>
            <div className="page-head">
              <h1>New post</h1>
            </div>
            <PostForm day={params.get("date") ?? hongKongToday()} events={events.data!} back={view} />
          </>
        )}
      </QueryGate>
    );
  return (
    <QueryGate queries={[slots, events]}>
      {() => {
        const post = slots.data!.flatMap((s) => s.posts).find((p) => p.id === id);
        if (!post) return <Missing back={view} backLabel="Social calendar" what="post" />;
        const event = events.data!.find((e) => e.id === post.slot.event_id);
        if (!editing || post.status === "posted") return <PostView post={post} eventName={event?.name} back={view} />;
        return (
          <>
            <BackLink to={`/social/${id}`}>{post.title}</BackLink>
            <div className="page-head">
              <div className="title-block">
                <h1>Edit {optionTitle(post)}</h1>
                <p className="muted">
                  {whenOf(post)} <PostStatus status={post.status} />
                </p>
              </div>
            </div>
            <PostForm key={post.id} post={post} events={events.data!} back={`/social/${id}`} />
          </>
        );
      }}
    </QueryGate>
  );
}

const whenOf = (post: SocialPost) => `${weekdayDay(post.slot.post_date)}${post.slot.post_time ? `, ${timeOf(post.slot.post_time)} Hong Kong time` : ""}`;

// A post: its steps first, then its pictures beside its caption, then its details, notes and history.
function PostView({ post, eventName, back }: { post: SocialPost; eventName?: string; back: string }) {
  const { posts } = post.slot;
  const { canDecide } = useSocialAccess();
  const steps = postSteps(post, { decides: canDecide });
  const today = hongKongToday();
  const row = (term: string, value: ReactNode) => (
    <div>
      <dt>{term}</dt>
      <dd>{value}</dd>
    </div>
  );
  const none = <span className="muted">None</span>;
  return (
    <div className="record-page post-page">
      <BackLink to={back}>Social calendar</BackLink>
      <div className="page-head">
        <div className="title-block">
          <h1>{optionTitle(post)}</h1>
          <p className="muted">
            {whenOf(post)}
            {post.status !== "posted" && `, ${inDays(post.slot.post_date, today)}`} {!steps && <PostStatus status={post.status} />}
          </p>
        </div>
        <div className="page-actions">
          <PostMoves post={post} />
          <PostTools post={post} />
        </div>
      </div>
      {posts.length > 1 && (
        <nav className="view-switch option-switch" aria-label="Options for this slot">
          {posts.map((p) => (
            <Link key={p.id} to={`/social/${p.id}`} aria-current={p.id === post.id ? "page" : undefined} aria-label={`Option ${p.option}: ${p.title}`}>
              {p.option}
            </Link>
          ))}
        </nav>
      )}
      <section className="card" aria-label="Progress">
        {steps ? <StepLine steps={steps} /> : <p className="order-cancelled">Not selected: another option was chosen for this day.</p>}
      </section>
      <div className="post-layout">
        <div className="post-side">
          <PostPreview key={post.id} slides={slidesOf(post)} ratio={post.ratio} title={post.title} />
          <Reactions post={post} />
        </div>
        <section className="card post-details">
          <div>
            <h2>Caption</h2>
            <PostText post={post} />
            <div className="post-buttons">
              <PostingTools post={post} />
            </div>
          </div>
          <div>
            <h2>Details</h2>
            <dl className="facts">
              {row("Type", POST_TYPES[post.type])}
              {row("Category", CATEGORIES[post.category])}
              {row("Event", eventName ? <Link to={`/events/${post.slot.event_id}`}>{eventName}</Link> : none)}
              {row(
                "Product",
                post.product_link ? (
                  <a href={post.product_link} target="_blank" rel="noreferrer">
                    {post.product_name || post.product_link}
                  </a>
                ) : (
                  post.product_name || none
                ),
              )}
              {row("Prepared by", post.created_by_name || <span className="muted">Not known</span>)}
              {post.posted_at &&
                row(
                  "Posted",
                  <>
                    <DateTime value={post.posted_at} />
                    {post.posted_link && (
                      <>
                        {", "}
                        <a href={post.posted_link} target="_blank" rel="noreferrer">
                          open on Instagram
                        </a>
                      </>
                    )}
                  </>,
                )}
            </dl>
          </div>
          {post.internal_notes && (
            <div>
              <h2>Internal notes</h2>
              <p className="pre-line">{post.internal_notes}</p>
            </div>
          )}
        </section>
      </div>
      <div className="record-row">
        <section className="card section">
          <NotesSection key={post.id} subject={{ social_post_id: post.id }} placeholder="Comment on this post" />
        </section>
        <section className="card section">
          <PostHistory key={post.id} postId={post.id} />
        </section>
      </div>
    </div>
  );
}

export function PostText({ post }: { post: SocialPost }) {
  if (!post.caption && !post.hashtags && !post.mentions) return <p className="muted">No caption yet.</p>;
  return (
    <div className="post-caption">
      {post.caption && <p className="pre-line">{post.caption}</p>}
      {post.hashtags && <p className="pre-line">{post.hashtags}</p>}
      {post.mentions && <p className="pre-line">{post.mentions}</p>}
    </div>
  );
}
