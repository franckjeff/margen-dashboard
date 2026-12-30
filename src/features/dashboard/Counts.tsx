import { Link } from "react-router";
import { useSignedIn } from "../../auth/AuthProvider";
import { useMenuCount } from "../../data/queries";
import { visiblePages, type PageName } from "../../lib/constants";
import { openMyTasks } from "../tasks/tasks";
import { arrangeTiles } from "./layout";

// The Dashboard's Counts: a few numbers, each opening the page it counts. Each asks the database for its number only,
// the same count as beside its menu item. Add a counter by adding a line to COUNTERS. Everyone sees the counters of
// the pages they have, unless roles narrows it: My tasks for everyone with tasks, open projects for everyone
// with Projects, open bug reports for admins.
type Counter = { label: string; page: PageName; roles?: string[] };
const COUNTERS: Counter[] = [
  { label: "My tasks", page: "tasks" },
  { label: "Open projects", page: "projects" },
  { label: "Organizations", page: "organizations" },
  { label: "Athletes", page: "athletes" },
  { label: "Users", page: "users" },
  { label: "Open bugs & suggestions", page: "bugs", roles: ["admin"] },
];
// The counters a role sees; a role with none doesn't get the Counts section.
export const countersFor = (role: string) => {
  const pages = visiblePages(role as Parameters<typeof visiblePages>[0]).map((p) => p.name);
  return COUNTERS.filter((c) => pages.includes(c.page) && (!c.roles || c.roles.includes(role)));
};

function CountTile({ counter }: { counter: Counter }) {
  const { role, userId } = useSignedIn();
  const count = useMenuCount(counter.page, role, userId);
  return (
    <Link to={`/${counter.page}`} className="card stat" onClick={counter.page === "tasks" ? openMyTasks : undefined}>
      <span className="stat-label">{counter.label}</span>
      <span className="stat-value">{count.data ?? "…"}</span>
    </Link>
  );
}

// The counters a role has, as tiles Customize can move and remove: their ids and labels.
export const counterTiles = (role: string) => countersFor(role).map((c) => ({ id: c.page as string, label: c.label }));

// tiles: this user's order of the counters, with the removed ones marked (see layout.ts).
export function Counts({ tiles }: { tiles?: string[] }) {
  const { role } = useSignedIn();
  const counters = countersFor(role);
  const shown = arrangeTiles(tiles, counters.map((c) => c.page))
    .filter((t) => !t.removed)
    .map((t) => counters.find((c) => c.page === t.id)!);
  if (!shown.length) return <p className="empty">Every counter is removed. Click Customize to add some back.</p>;
  return (
    <div className="stats">
      {shown.map((c) => (
        <CountTile key={c.page} counter={c} />
      ))}
    </div>
  );
}
