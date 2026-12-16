import { Link } from "react-router";
import { useSignedIn } from "../../auth/AuthProvider";
import { useMenuCount } from "../../data/queries";
import type { PageName } from "../../lib/constants";

// The admin Dashboard's Counts: a few numbers, each opening the page it counts. Each asks the database for its number
// only, the same count as beside its menu item. Add a counter by adding a line to COUNTERS.
type Counter = { label: string; page: PageName };
const COUNTERS: Counter[] = [{ label: "Open bug reports", page: "bugs" }];

function CountTile({ counter }: { counter: Counter }) {
  const { role, userId } = useSignedIn();
  const count = useMenuCount(counter.page, role, userId);
  return (
    <Link to={`/${counter.page}`} className="card stat">
      <span className="stat-label">{counter.label}</span>
      <span className="stat-value">{count.data ?? "…"}</span>
    </Link>
  );
}

export function Counts() {
  return (
    <div className="stats">
      {COUNTERS.map((c) => (
        <CountTile key={c.page} counter={c} />
      ))}
    </div>
  );
}
