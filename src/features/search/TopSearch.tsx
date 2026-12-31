import { useQuery } from "@tanstack/react-query";
import { useEffect, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type ReactNode, type RefObject } from "react";
import { useNavigate } from "react-router";
import { useSignedIn } from "../../auth/AuthProvider";
import { LIST_SEARCH_NEXT } from "../../components/ListPage";
import { useTasks } from "../../data/queries";
import { LEAD_STATUSES, CLUB_STATUSES, ORDER_STATUSES, clubStatus, PROJECT_STATUSES, TASK_STATUSES, visiblePages, type PageName } from "../../lib/constants";
import { formatDate, formatDateTime, formatDay, formatDays } from "../../lib/format";
import type { Role } from "../../lib/roles";
import { supabase, unwrap } from "../../lib/supabase";
import { setUiValue } from "../../lib/uiState";
import { HomeFlag } from "../athletes/athleteFields";
import { CALL_STATUSES } from "../calls/calls";
import { taskPath } from "../tasks/tasks";

// The search at the top of every page: Ctrl/Cmd+K, or a click on the box, opens a window that finds tasks, projects,
// orders, clients, athletes, events, calls, leads and factories by name, number, description or a note on them. The database
// answers under the person's own access rules, so it never finds more than they could open.

export type Kind = "task" | "project" | "order" | "organization" | "contact" | "athlete" | "event" | "call" | "lead" | "factory";
export type Hit = { kind: Kind; id: string; title: string; detail: Record<string, unknown>; snippet: string | null; rank: number };
// What Recent remembers of a result opened from the search.
type Recent = { kind: Kind; id: string; title: string; path: string; sub: string };

// The groups, in the order shown; Clients holds clubs and contacts.
const GROUPS: { label: string; kinds: Kind[]; page: PageName }[] = [
  { label: "Tasks", kinds: ["task"], page: "tasks" },
  { label: "Projects", kinds: ["project"], page: "projects" },
  { label: "Orders", kinds: ["order"], page: "customs" },
  { label: "Clients", kinds: ["organization", "contact"], page: "organizations" },
  { label: "Athletes", kinds: ["athlete"], page: "athletes" },
  { label: "Events", kinds: ["event"], page: "events" },
  { label: "Calls", kinds: ["call"], page: "calls" },
  { label: "Leads", kinds: ["lead"], page: "leads" },
  { label: "Factories", kinds: ["factory"], page: "factories" },
];

const LIST_OF: Record<Kind, PageName> = {
  task: "tasks",
  project: "projects",
  order: "customs",
  organization: "organizations",
  contact: "contacts",
  athlete: "athletes",
  event: "events",
  call: "calls",
  lead: "leads",
  factory: "factories",
};

const str = (v: unknown) => (typeof v === "string" && v ? v : "");

// Where a result opens, or null when the person has no page for it (it's then left out).
export function pathOf(hit: Pick<Hit, "kind" | "id" | "detail">, role: Role): string | null {
  const pages = new Set(visiblePages(role).map((p) => p.name));
  if (hit.kind === "organization" && role === "club") return "/my-organization";
  if (hit.kind === "factory" && role === "factory") return "/my-factory";
  if (hit.kind === "athlete" && role === "athlete") return "/my-athlete";
  const page = LIST_OF[hit.kind];
  if (!pages.has(page)) return null;
  if (hit.kind === "task") return taskPath({ number: Number(hit.detail.number) });
  return `/${page}/${hit.id}`;
}

// Whether a result is finished (a done task, a shipped order…), and the word for it; finished results are greyed out
// and listed after the open ones.
export function doneOf(hit: Pick<Hit, "kind" | "detail">): string | null {
  const status = str(hit.detail.status);
  if (hit.kind === "task" && status === "done") return "Done";
  if (hit.kind === "call" && (status === "done" || status === "cancelled")) return CALL_STATUSES[status];
  if (hit.kind === "project" && (status === "done" || status === "archived")) return PROJECT_STATUSES[status];
  if (hit.kind === "order") {
    if (status === "shipped" || status === "cancelled") return ORDER_STATUSES[status];
    if (hit.detail.archived) return "Archived";
  }
  return null;
}

// The short line under a result: status, who has it, when it's due (or else when it was created), and so on.
// A club sees an order's status with fewer steps.
export function subOf(hit: Pick<Hit, "kind" | "detail">, club = false): string {
  const d = hit.detail;
  const due = str(d.due) ? `due ${formatDay(str(d.due))}` : str(d.created) ? `created ${formatDate(str(d.created))}` : "";
  const place = [str(d.state), str(d.country)].filter(Boolean).join(", ");
  const parts: string[] = (() => {
    switch (hit.kind) {
      case "task":
        return [TASK_STATUSES[str(d.status)] ?? "", str(d.assignee) || "Nobody yet", due];
      case "project":
        return [PROJECT_STATUSES[str(d.status)] ?? "", str(d.owner), due, d.admins_only ? "Private" : ""];
      case "order":
        return [str(d.organization), (club ? CLUB_STATUSES[clubStatus(str(d.status))] : ORDER_STATUSES[str(d.status)]) ?? "", d.archived ? "Archived" : "", due];
      case "organization":
        return ["Club", place];
      case "contact":
        return ["Contact", place];
      case "athlete":
        return [place];
      case "event":
        return [str(d.date) ? formatDays(str(d.date), str(d.end)) : "", place];
      case "call":
        return [CALL_STATUSES[str(d.status)] ?? "", str(d.at) ? formatDateTime(str(d.at)) : "", str(d.topic)];
      case "lead":
        return [str(d.organization), LEAD_STATUSES[str(d.status)] ?? "", str(d.country)];
      case "factory":
        return [str(d.country)];
    }
  })();
  return parts.filter(Boolean).join(" · ");
}

const recentKey = (userId: string) => `margen.recentSearch.${userId}`;
function readRecent(userId: string): Recent[] {
  try {
    const list = JSON.parse(localStorage.getItem(recentKey(userId)) ?? "[]");
    return Array.isArray(list) ? (list as Recent[]).slice(0, 8) : [];
  } catch {
    return [];
  }
}
function remember(userId: string, item: Recent) {
  try {
    const list = [item, ...readRecent(userId).filter((r) => !(r.kind === item.kind && r.id === item.id))].slice(0, 8);
    localStorage.setItem(recentKey(userId), JSON.stringify(list));
  } catch {
    // Private browsing, say: Recent just isn't kept.
  }
}

// The search, once typing pauses.
function useSettledValue(value: string, ms = 200) {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const timer = window.setTimeout(() => setSettled(value), ms);
    return () => window.clearTimeout(timer);
  }, [value, ms]);
  return settled;
}

const searchable = (q: string) => q.trim().length >= 2 || /^#?\d+$/.test(q.trim());
// A Mac (or iPhone, iPad) shows ⌘K; everything else Ctrl K. navigator.platform is going away, so the newer
// userAgentData is asked first, then the user agent.
const isMac = (() => {
  if (typeof navigator === "undefined") return false;
  const platform = (navigator as Navigator & { userAgentData?: { platform?: string } }).userAgentData?.platform || navigator.platform || navigator.userAgent;
  return /mac|iphone|ipad|ios/i.test(platform);
})();

// The box in the bar at the top of every page, and the window it opens. Ctrl/Cmd+K opens it from anywhere.
export function TopSearch() {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpen(true);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  return (
    <div className="top-search">
      <button type="button" className="top-search-box" onClick={() => setOpen(true)} aria-label="Search everything" aria-keyshortcuts={isMac ? "Meta+K" : "Control+K"}>
        <SearchGlass />
        <span className="top-search-text">Search…</span>
        <kbd>{isMac ? "⌘K" : "Ctrl K"}</kbd>
      </button>
      {open && <SearchWindow onClose={() => setOpen(false)} />}
    </div>
  );
}

function SearchGlass() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
      <circle cx="11" cy="11" r="7" />
      <path d="m20 20-3.5-3.5" />
    </svg>
  );
}

type Row = { key: string; path: string; title: ReactNode; sub: string; snippet?: string | null; recent: Recent; flag?: ReactNode; done?: string | null };

// Keeps --seen-height on the window at the height left above a phone's keyboard, which covers the page without resizing it.
function useSeenHeight(dialog: RefObject<HTMLDialogElement | null>) {
  useEffect(() => {
    const seen = window.visualViewport;
    if (!seen) return;
    const set = () => dialog.current?.style.setProperty("--seen-height", `${seen.height}px`);
    set();
    seen.addEventListener("resize", set);
    return () => seen.removeEventListener("resize", set);
  }, [dialog]);
}

export function SearchWindow({ onClose }: { onClose: () => void }) {
  const { userId, role } = useSignedIn();
  const navigate = useNavigate();
  const dialog = useRef<HTMLDialogElement>(null);
  const input = useRef<HTMLInputElement>(null);
  useSeenHeight(dialog);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  // Enter pressed before the results came: the search it was for, so the top result opens as soon as they do.
  const enterFor = useRef<string | null>(null);
  const settled = useSettledValue(query.trim(), 150);
  const results = useQuery({
    queryKey: ["topSearch", settled],
    enabled: searchable(settled),
    staleTime: 15_000,
    queryFn: async (): Promise<Hit[]> => unwrap(await supabase.rpc("search_everything", { query: settled, per_kind: 5 })) as Hit[],
  });
  const tasks = useTasks();

  useEffect(() => {
    const d = dialog.current;
    if (d && typeof d.showModal === "function" && !d.open) d.showModal();
    else d?.setAttribute("open", "");
    input.current?.focus();
    return () => {
      if (d && typeof d.close === "function" && d.open) d.close();
    };
  }, []);

  // The sections shown: results grouped, or (with nothing typed) Recent and My tasks.
  const sections = useMemo((): { label: string; rows: Row[]; seeAll?: () => void }[] => {
    const typed = searchable(query);
    if (!typed) {
      const recent = readRecent(userId).map(
        (r): Row => ({ key: `recent-${r.kind}-${r.id}`, path: r.path, title: r.title, sub: r.sub, recent: r }),
      );
      const mine = (tasks.data ?? [])
        .filter((t) => t.assignee_id === userId && t.status !== "done")
        .sort((a, b) => (a.due_date ?? "9999").localeCompare(b.due_date ?? "9999"))
        .slice(0, 6)
        .map((t): Row => {
          const hit = { kind: "task" as const, id: t.id, detail: { number: t.number, status: t.status, assignee: t.assignee_name, due: t.due_date } };
          const path = taskPath(t);
          const sub = subOf(hit);
          return { key: `mine-${t.id}`, path, title: `#${t.number} ${t.title}`, sub, recent: { kind: "task", id: t.id, title: `#${t.number} ${t.title}`, path, sub } };
        });
      return [
        { label: "Recent", rows: recent },
        { label: "My tasks", rows: mine },
      ].filter((s) => s.rows.length > 0);
    }
    if (settled !== query.trim()) return [];
    const hits = results.data ?? [];
    return GROUPS.map((g) => {
      const rows = hits
        .filter((h) => g.kinds.includes(h.kind))
        .flatMap((h): Row[] => {
          const path = pathOf(h, role);
          if (!path) return [];
          const title = h.kind === "task" ? `#${String(h.detail.number)} ${h.title}` : h.title;
          const sub = subOf(h, role === "club");
          return [
            {
              key: `${h.kind}-${h.id}`,
              path,
              title,
              sub,
              snippet: h.snippet ? `${h.detail.found_in === "note" ? "In a note: " : ""}${h.snippet}` : null,
              recent: { kind: h.kind, id: h.id, title, path, sub },
              done: doneOf(h),
              flag: h.kind === "athlete" ? <HomeFlag athlete={{ state: str(h.detail.state) || null, country: str(h.detail.country) || null }} /> : undefined,
            },
          ];
        })
        // Open results first, finished ones after (the sort keeps the best match first within each).
        .sort((a, b) => Number(Boolean(a.done)) - Number(Boolean(b.done)));
      const listPage = g.kinds[0] === "organization" ? "organizations" : g.page;
      const canList = visiblePages(role).some((p) => p.name === listPage);
      return {
        label: g.label,
        rows,
        seeAll:
          // Tasks and Projects have no search box, so there's nothing to carry the search over to.
          canList && rows.length >= 5 && listPage !== "tasks" && listPage !== "projects"
            ? () => {
                setUiValue(LIST_SEARCH_NEXT, query.trim());
                onClose();
                navigate(`/${listPage}`);
              }
            : undefined,
      };
    }).filter((s) => s.rows.length > 0);
  }, [query, settled, results.data, tasks.data, userId, role, navigate, onClose]);

  const flat = sections.flatMap((s) => s.rows);
  const activeNow = Math.min(active, Math.max(flat.length - 1, 0));

  const go = (row: Row) => {
    remember(userId, row.recent);
    onClose();
    navigate(row.path);
  };

  const onKeyDown = (e: ReactKeyboardEvent) => {
    if (e.key === "Escape") {
      // A search box's first Esc would only clear it: close the window instead.
      e.preventDefault();
      onClose();
    } else if (e.key === "ArrowDown") {
      e.preventDefault();
      setActive((activeNow + 1) % Math.max(flat.length, 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive((activeNow - 1 + flat.length) % Math.max(flat.length, 1));
    } else if (e.key === "Enter") {
      e.preventDefault();
      const ready = !searchable(query) || (settled === query.trim() && !results.isFetching);
      const row = flat[activeNow];
      if (ready && row) go(row);
      else if (!ready) enterFor.current = query.trim();
    }
  };

  // Opens the top result once the search Enter was pressed for has answered.
  const resultsReady = searchable(query) && settled === query.trim() && !results.isFetching && results.isSuccess;
  useEffect(() => {
    if (enterFor.current === null || !resultsReady || enterFor.current !== query.trim()) return;
    enterFor.current = null;
    const row = flat[0];
    if (row) go(row);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resultsReady]);

  // Keeps the highlighted result in view while moving with the arrows.
  useEffect(() => {
    dialog.current?.querySelector<HTMLElement>(`[data-index="${activeNow}"]`)?.scrollIntoView?.({ block: "nearest" });
  }, [activeNow]);

  const typed = searchable(query);
  const waiting = typed && (settled !== query.trim() || results.isFetching);
  // Each section's first result's place in the whole list, for the arrows.
  const starts = sections.map((_, n) => sections.slice(0, n).reduce((sum, s) => sum + s.rows.length, 0));
  return (
    <dialog
      ref={dialog}
      className="dialog search-window"
      aria-label="Search everything"
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="search-window-input">
        <SearchGlass />
        <input
          ref={input}
          type="search"
          role="combobox"
          aria-expanded="true"
          aria-controls="search-results"
          aria-activedescendant={flat.length ? `search-result-${activeNow}` : undefined}
          aria-label="Search everything"
          placeholder="Task number, title, project, order ID, club, athlete, event, call…"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setActive(0);
            enterFor.current = null;
          }}
          onKeyDown={onKeyDown}
          autoComplete="off"
          spellCheck={false}
        />
        <kbd>Esc</kbd>
        <button type="button" className="link-button search-window-close" onClick={onClose}>
          Close
        </button>
      </div>
      <div id="search-results" className="search-results" role="listbox" aria-label="Results">
        {sections.map((s, n) => (
          <section key={s.label} className="search-group">
            <h3>{s.label}</h3>
            {s.rows.map((row, r) => {
              const i = starts[n] + r;
              return (
                <div
                  key={row.key}
                  id={`search-result-${i}`}
                  data-index={i}
                  role="option"
                  aria-selected={i === activeNow}
                  className={`search-result${i === activeNow ? " active" : ""}${row.done ? " done" : ""}`}
                  onMouseMove={() => i !== activeNow && setActive(i)}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => go(row)}
                >
                  <span className="search-result-title">
                    {row.flag}
                    {row.title}
                    {row.done && <span className="search-done-tag">{row.done}</span>}
                  </span>
                  {row.sub && <span className="search-result-sub">{row.sub}</span>}
                  {row.snippet && <span className="search-result-snippet">{row.snippet}</span>}
                </div>
              );
            })}
            {s.seeAll && (
              <button type="button" className="link-button search-see-all" onMouseDown={(e) => e.preventDefault()} onClick={s.seeAll}>
                See all {s.label.toLowerCase()}
              </button>
            )}
          </section>
        ))}
        {typed && !waiting && results.isSuccess && sections.length === 0 && <p className="empty">Nothing found for “{query.trim()}”.</p>}
        {typed && results.isError && <p className="empty">The search didn&apos;t work. Try again in a moment.</p>}
        {waiting && sections.length === 0 && <p className="empty">Searching…</p>}
        {!typed && sections.length === 0 && <p className="empty">Type a task number, a name, an order ID or a word from a note.</p>}
      </div>
      <p className="search-window-keys muted">
        <kbd>↑</kbd>
        <kbd>↓</kbd> to move · <kbd>Enter</kbd> to open · <kbd>Esc</kbd> to close
      </p>
    </dialog>
  );
}
