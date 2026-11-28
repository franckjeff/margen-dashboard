import { Link } from "react-router";
import { loadingState, OrderBadge } from "../../components/ui";
import { useDashboardCounts } from "../../data/queries";
import { orderListOf, PRODUCTION_STATUSES } from "../../lib/constants";
import { FLOW_STATUSES, SIDE_STATUSES } from "./statusCounts";

// The production steps shown inside In production, in order: orders the factory hasn't started first.
export const PRODUCTION_STEPS = [
  { id: "not_started", label: "Not started" },
  ...Object.entries(PRODUCTION_STATUSES).map(([id, label]) => ({ id, label })),
];

// How many of the orders in production are at each step, with a bar for its share of them.
function ProductionSteps({ counts }: { counts: Record<string, number> }) {
  const total = PRODUCTION_STEPS.reduce((sum, s) => sum + (counts[s.id] ?? 0), 0);
  return (
    <ul className="pipe-steps" aria-label="In production by step">
      {PRODUCTION_STEPS.map((s) => {
        const n = counts[s.id] ?? 0;
        return (
          <li key={s.id} className={n ? undefined : "none"}>
            <span className="pipe-step-label">{s.label}</span>
            <span className="pipe-step-bar" aria-hidden="true">
              <span style={{ width: total ? `${(n / total) * 100}%` : 0 }} />
            </span>
            <span className="pipe-step-count" data-testid={`step-count-${s.id}`}>
              {n}
            </span>
          </li>
        );
      })}
    </ul>
  );
}

// The admin Dashboard's orders by status: a card for each step an order moves through (Received, Accepted,
// In production, Shipped) with the number of orders in it now, and In production broken down by production
// step. Cancelled sits beside them. Each card opens the page that lists its orders.
export function OrderFlow() {
  // Counted by the database, leaving out archived orders.
  const counts = useDashboardCounts();
  const waiting = loadingState([counts]);

  const stage = (status: string) => (
    <Link to={`/${orderListOf({ order_status: status, archived_at: null })}`} className="card pipe-stage" key={status}>
      <OrderBadge status={status} />
      <span className="pipe-count" data-testid={`flow-count-${status}`}>
        {counts.data?.order_statuses[status] ?? 0}
      </span>
      {status === "in_production" && <ProductionSteps counts={counts.data?.production_statuses ?? {}} />}
    </Link>
  );

  return (
    <section className="card section order-flow" aria-label="Orders by status">
      <div className="section-title">
        <h2>Orders by status</h2>
        <span className="muted small">Archived orders aren't counted.</span>
      </div>
      {waiting ?? (
        <div className="pipeline">
          <div className="pipe-main">{FLOW_STATUSES.map(stage)}</div>
          <div className="pipe-side">{SIDE_STATUSES.map(stage)}</div>
        </div>
      )}
    </section>
  );
}
