import { Link, useSearchParams } from "react-router";
import { RecordHistory } from "../../components/RecordHistory";
import { BackLink, DateTime, Missing, OrDash, QueryGate } from "../../components/ui";
import { useEvents, useSocialSlots, type SocialPost } from "../../data/queries";
import { useUiState } from "../../lib/uiState";
import { NotesSection } from "../notes/NotesSection";
import { PostForm } from "./PostForm";
import { PostMoves, PostingTools, PostStatus, PostTools, Reactions } from "./PostActions";
import { PostPreview } from "./PostPreview";
import { hongKongToday, timeOf, weekdayDay } from "./social";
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
        return (
          <>
            <BackLink to={editing ? `/social/${id}` : view}>{editing ? post.title : "Social calendar"}</BackLink>
            <div className="page-head">
              <div className="title-block">
                <h1>{editing ? `Edit ${optionTitle(post)}` : optionTitle(post)}</h1>
                <p className="muted">
                  {weekdayDay(post.slot.post_date)}
                  {post.slot.post_time && `, ${timeOf(post.slot.post_time)} Hong Kong time`} <PostStatus status={post.status} />
                </p>
              </div>
              {!editing && <PostTools post={post} />}
            </div>
            {editing && post.status !== "posted" ? (
              <PostForm key={post.id} post={post} events={events.data!} back={`/social/${id}`} />
            ) : (
              <PostView post={post} eventName={event?.name} />
            )}
          </>
        );
      }}
    </QueryGate>
  );
}

function PostView({ post, eventName }: { post: SocialPost; eventName?: string }) {
  const { posts } = post.slot;
  return (
    <>
      {posts.length > 1 && (
        <nav className="view-switch option-switch" aria-label="Options for this slot">
          {posts.map((p) => (
            <Link key={p.id} to={`/social/${p.id}`} aria-current={p.id === post.id ? "page" : undefined} aria-label={`Option ${p.option}: ${p.title}`}>
              {p.option}
            </Link>
          ))}
        </nav>
      )}
      <div className="post-layout">
        <div className="post-side">
          <PostPreview key={post.id} slides={slidesOf(post)} ratio={post.ratio} title={post.title} />
          <Reactions post={post} />
        </div>
        <div className="post-main">
          <section className="card post-fields">
            <div className="post-buttons">
              <PostMoves post={post} />
              <PostingTools post={post} />
            </div>
            <h2>Caption</h2>
            <PostText post={post} />
            <dl className="details across">
              <div>
                <dt>Type</dt>
                <dd>{POST_TYPES[post.type]}</dd>
              </div>
              <div>
                <dt>Category</dt>
                <dd>{CATEGORIES[post.category]}</dd>
              </div>
              <div>
                <dt>Event</dt>
                <dd>{eventName ? <Link to={`/events/${post.slot.event_id}`}>{eventName}</Link> : <OrDash />}</dd>
              </div>
              <div>
                <dt>Product</dt>
                <dd>
                  {post.product_link ? (
                    <a href={post.product_link} target="_blank" rel="noreferrer">
                      {post.product_name || post.product_link}
                    </a>
                  ) : (
                    <OrDash>{post.product_name}</OrDash>
                  )}
                </dd>
              </div>
              <div>
                <dt>Prepared by</dt>
                <dd>
                  <OrDash>{post.created_by_name}</OrDash>
                </dd>
              </div>
              {post.posted_at && (
                <div>
                  <dt>Posted</dt>
                  <dd>
                    <DateTime value={post.posted_at} />
                    {post.posted_link && (
                      <>
                        {" · "}
                        <a href={post.posted_link} target="_blank" rel="noreferrer">
                          Open on Instagram
                        </a>
                      </>
                    )}
                  </dd>
                </div>
              )}
            </dl>
            {post.internal_notes && (
              <>
                <h2>Internal notes</h2>
                <p className="pre-line">{post.internal_notes}</p>
              </>
            )}
          </section>
          <section className="card post-fields">
            <NotesSection key={post.id} subject={{ social_post_id: post.id }} placeholder="Comment on this post" />
          </section>
          <section className="card post-fields">
            <RecordHistory column="social_post_id" id={post.id} />
          </section>
        </div>
      </div>
    </>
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
