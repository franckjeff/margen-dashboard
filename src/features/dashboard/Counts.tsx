import { Link } from "react-router";
import { useSignedIn } from "../../auth/AuthProvider";
import { useDashboardCounts, useMenuCount, useMyOrderCounts, type DashboardCounts, type OrderCounts } from "../../data/queries";
import { OPEN_ORDER_STATUSES, type PageName } from "../../lib/constants";

// The blocks of the Dashboard's Counts section. Each user picks which ones it shows, and in what order, with
// Customize; usual says which it shows until they do. Each block counts only what that user can see.

export type CountTile = { id: string; label: string; to: string; useValue: () => number | undefined };

// Counted together by the database in one request (dashboard_counts), for admins.
const counted = (id: keyof Omit<DashboardCounts, "order_statuses" | "production_statuses">, label: string, to: string): CountTile => ({
  id,
  label,
  to,
  useValue: () => useDashboardCounts().data?.[id],
});
// The number shown beside a menu item.
const listed = (id: string, label: string, page: PageName): CountTile => ({
  id,
  label,
  to: `/${page}`,
  useValue: () => {
    const { role, userId } = useSignedIn();
    return useMenuCount(page, role, userId).data;
  },
});
// A factory or client user's own orders, counted by the database in one request (my_order_counts).
const ownOrders = (id: string, label: string, to: string, count: (counts: OrderCounts) => number): CountTile => ({
  id,
  label,
  to,
  useValue: () => {
    const counts = useMyOrderCounts().data;
    return counts && count(counts);
  },
});
const inStatus = (counts: OrderCounts, status: string) => counts.order_statuses[status] ?? 0;

const ORDER_PAGES = [
  listed("orders_new", "New orders", "customs"),
  listed("orders_in_production", "In production", "production-orders"),
  listed("orders_shipped", "Shipped", "shipped-orders"),
  listed("orders_archived", "Cancelled & archived", "archived-orders"),
];

export const ADMIN_TILES: CountTile[] = [
  counted("orders", "Orders", "/customs"),
  counted("new_order_requests", "New order requests", "/order-requests"),
  counted("open_leads", "Open leads", "/leads"),
  counted("athletes", "Athletes", "/athletes"),
  counted("organizations", "Organizations", "/organizations"),
  counted("contacts", "Contacts", "/contacts"),
  counted("links", "Links", "/organizations"),
  counted("contacts_without_organization", "Contacts without an organization", "/contacts"),
  ...ORDER_PAGES,
  listed("my_tasks", "My open tasks", "tasks"),
  listed("leads", "All leads", "leads"),
  listed("factories", "Factories", "factories"),
  listed("users", "Users", "users"),
  listed("open_bugs", "Open bug reports", "bugs"),
];
export const ADMIN_USUAL = [...ADMIN_TILES.slice(0, 8).map((t) => t.id), "open_bugs"];

const OWN_ORDERS = [
  // Archived orders aren't open, whatever their status, and order_statuses leaves them out.
  ownOrders("open_orders", "Open orders", "/customs", (counts) => OPEN_ORDER_STATUSES.reduce((n, s) => n + inStatus(counts, s), 0)),
  ownOrders("in_production", "In production", "/production-orders", (counts) => inStatus(counts, "in_production")),
  ownOrders("all_orders", "All orders", "/customs", (counts) => counts.orders),
];
const OWN_USUAL = OWN_ORDERS.map((t) => t.id);

export const FACTORY_TILES: CountTile[] = [
  ...OWN_ORDERS,
  ...ORDER_PAGES.filter((t) => t.id !== "orders_in_production"),
  listed("my_tasks", "My open tasks", "tasks"),
  listed("my_contacts", "Contacts", "my-contacts"),
];
export const CLIENT_TILES: CountTile[] = FACTORY_TILES.filter((t) => t.id !== "my_tasks");
export const FACTORY_USUAL = OWN_USUAL;
export const CLIENT_USUAL = OWN_USUAL;

export const tileLabels = (tiles: CountTile[]) => Object.fromEntries(tiles.map((t) => [t.id, t.label]));

function Tile({ tile }: { tile: CountTile }) {
  const value = tile.useValue();
  return (
    <Link to={tile.to} className="card stat">
      <span className="stat-label">{tile.label}</span>
      <span className="stat-value">{value ?? "…"}</span>
    </Link>
  );
}

// The chosen blocks, in the chosen order.
export function CountTiles({ tiles, choices }: { tiles: string[]; choices: CountTile[] }) {
  const shown = tiles.map((id) => choices.find((t) => t.id === id)).filter((t): t is CountTile => !!t);
  if (!shown.length) return <p className="empty">No counts chosen. Click Customize to add some.</p>;
  return (
    <div className="stats">
      {shown.map((t) => (
        <Tile key={t.id} tile={t} />
      ))}
    </div>
  );
}
