import { useEffect } from "react";
import { Link, useLocation, useSearchParams } from "react-router";
import { loadingState, Options } from "../../components/ui";
import { useEvents, useSocialSlots, type SocialPost, type SocialSlot } from "../../data/queries";
import { setUiValue, useUiState } from "../../lib/uiState";
import { SOCIAL_VIEW } from "./PostPage";
import { SocialCalendar } from "./SocialCalendar";
import { SocialReview } from "./SocialReview";
import { SocialUpcoming } from "./SocialUpcoming";
import { useSocialAccess } from "./socialActions";
import { CATEGORIES, POST_STATUSES } from "../../lib/constants";

const VIEWS: Record<string, string> = { calendar: "Calendar", upcoming: "Upcoming", review: "Review" };
const LAST = "socialFilters";

// The Social calendar: a month, the posts coming up, or the ones waiting for approval. The view, month and filters
// are in the link (#/social/upcoming?status=draft), so any of them can be shared, and they follow from view to view.
export function SocialPage({ view }: { view: string }) {
  const slots = useSocialSlots();
  const events = useEvents();
  const { canEdit } = useSocialAccess();
  const { pathname, search } = useLocation();
  const [params, setParams] = useSearchParams();
  const [last] = useUiState(LAST, "");
  const all = slots.data ?? [];
  const loading = loadingState([slots, events]);

  // A post's page leads back here, as it was.
  useEffect(() => {
    setUiValue(SOCIAL_VIEW, `${pathname}${search}`);
    setUiValue(LAST, search);
  }, [pathname, search]);

  const set = (key: string, value: string) => {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value);
    else next.delete(key);
    setParams(next, { replace: true });
  };
  const status = params.get("status") ?? "";
  const category = params.get("category") ?? "";
  const text = (params.get("search") ?? "").trim().toLowerCase();
  const matches = (p: SocialPost) =>
    (!status || p.status === status) && (!category || p.category === category) && (view !== "upcoming" || !text || `${p.title} ${p.caption ?? ""}`.toLowerCase().includes(text));
  const shown: SocialSlot[] = all.map((s) => ({ ...s, posts: s.posts.filter(matches) })).filter((s) => s.posts.length);
  const waiting = all.flatMap((s) => s.posts).filter((p) => p.status === "pending").length;
  const filtered = Boolean(status || category || (view === "upcoming" && text));

  return (
    <>
      {waiting > 0 && view !== "review" && (
        <p className="social-waiting">
          <Link to="/social/review">{waiting} awaiting approval</Link>
        </p>
      )}
      <div className="page-head">
        <h1>Social calendar</h1>
        <nav className="view-switch" aria-label="Show posts as">
          {Object.entries(VIEWS).map(([key, label]) => (
            <Link key={key} to={`/social${key === "calendar" ? "" : `/${key}`}${key === "review" ? "" : view === "review" ? last : search}`} aria-current={view === key ? "page" : undefined}>
              {label}
            </Link>
          ))}
        </nav>
        {view !== "review" && (
          <>
            <select className="filter" aria-label="Filter by status" value={status} onChange={(e) => set("status", e.target.value)}>
              <Options labels={POST_STATUSES} emptyLabel="All statuses" />
            </select>
            <select className="filter" aria-label="Filter by category" value={category} onChange={(e) => set("category", e.target.value)}>
              <Options labels={CATEGORIES} emptyLabel="All categories" />
            </select>
          </>
        )}
        {view === "upcoming" && (
          <input type="search" className="filter" aria-label="Search titles and captions" placeholder="Search posts" value={params.get("search") ?? ""} onChange={(e) => set("search", e.target.value)} />
        )}
        {filtered && view !== "review" && (
          <button
            type="button"
            className="ghost small"
            onClick={() => {
              const next = new URLSearchParams(params);
              for (const k of ["status", "category", "search"]) next.delete(k);
              setParams(next, { replace: true });
            }}
          >
            Clear filters
          </button>
        )}
        {canEdit && (
          <Link to="/social/new" className="button primary">
            Add post
          </Link>
        )}
      </div>
      {loading ??
        (view === "review" ? (
          <SocialReview slots={all} />
        ) : view === "upcoming" ? (
          <SocialUpcoming slots={shown} filtered={filtered} past={params.get("past") === "1"} onPast={(on) => set("past", on ? "1" : "")} />
        ) : (
          <SocialCalendar
            slots={shown}
            events={events.data!}
            month={params.get("month")}
            onMonth={(m) => set("month", m)}
            showEvents={params.get("events") !== "off"}
            onShowEvents={(on) => set("events", on ? "" : "off")}
          />
        ))}
    </>
  );
}
