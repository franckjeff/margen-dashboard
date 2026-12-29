import type { User } from "../../data/queries";

// How the Users table is ordered: click a column name to sort by it, click again to reverse it.
// Kept while moving between pages, like the access level filter.
type SortColumn = "email" | "last_seen_at" | "last_sign_in_at";

export type UserSort = { column: SortColumn; descending: boolean };

export const BY_EMAIL: UserSort = { column: "email", descending: false };

// Dates start newest first; the email starts A to Z.
const nextSort = (sort: UserSort, column: SortColumn): UserSort =>
  sort.column === column ? { column, descending: !sort.descending } : { column, descending: column !== "email" };

// The signed-in user comes first, then the rest in the chosen order (by email when equal). Users who never
// signed in come last either way.
// A user's name, or their email when they have none.
export const userName = (u: User) => `${u.first_name ?? ""} ${u.last_name ?? ""}`.trim() || (u.email ?? "");

export function sortUsers(users: User[], { column, descending }: UserSort, me: string): User[] {
  const byEmail = (a: User, b: User) => (a.email ?? "").localeCompare(b.email ?? "");
  const compare = (a: User, b: User) => {
    const x = a[column];
    const y = b[column];
    if (x === y) return byEmail(a, b);
    if (!x) return 1;
    if (!y) return -1;
    return (descending ? -1 : 1) * x.localeCompare(y) || byEmail(a, b);
  };
  return [...users].sort((a, b) => Number(b.id === me) - Number(a.id === me) || compare(a, b));
}

// A column name that sorts the table when clicked, with an arrow showing the current order.
export function SortHeader({ label, column, sort, onSort, className }: { label: string; column: SortColumn; sort: UserSort; onSort: (s: UserSort) => void; className?: string }) {
  const active = sort.column === column;
  return (
    <th className={className} aria-sort={active ? (sort.descending ? "descending" : "ascending") : "none"}>
      <button type="button" className="sort-button" onClick={() => onSort(nextSort(sort, column))}>
        {label}
        <span className="sort-arrow" aria-hidden="true">
          {active ? (sort.descending ? "▼" : "▲") : "↕"}
        </span>
      </button>
    </th>
  );
}
