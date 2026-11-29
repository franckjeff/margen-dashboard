import type { ReactNode } from "react";
import { Link } from "react-router";
import { loadingState, OrderBadge } from "../../components/ui";
import { useDashboardCounts, useOrders, type DashboardCounts } from "../../data/queries";
import { orderListOf, PRODUCTION_STATUSES } from "../../lib/constants";
import { FACTORY_FLOW_STATUSES, FLOW_STATUSES, SIDE_STATUSES } from "./statusCounts";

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

type FlowCounts = Pick<DashboardCounts, "order_statuses" | "production_statuses">;

// A card for each status with the number of orders in it now, In production broken down by production step.
// side sits beside the main ones. Each card opens the page that lists its orders.
function Flow({ counts, main, side, className }: { counts?: FlowCounts; main: string[]; side?: string[]; className?: string }) {
  const stage = (status: string) => (
    <Link to={`/${orderListOf({ order_status: status, archived_at: null })}`} className="card pipe-stage" key={status}>
      <OrderBadge status={status} />
      <span className="pipe-count" data-testid={`flow-count-${status}`}>
        {counts?.order_statuses[status] ?? 0}
      </span>
      {status === "in_production" && <ProductionSteps counts={counts?.production_statuses ?? {}} />}
    </Link>
  );
  return (
    <div className="pipeline">
      <div className={className ? `pipe-main ${className}` : "pipe-main"}>{main.map(stage)}</div>
      {side && <div className="pipe-side">{side.map(stage)}</div>}
    </div>
  );
}

function FlowSection({ children }: { children: ReactNode }) {
  return (
    <section className="card section order-flow" aria-label="Orders by status">
      <div className="section-title">
        <h2>Orders by status</h2>
        <span className="muted small">Archived orders aren't counted.</span>
      </div>
      {children}
    </section>
  );
}

// The admin Dashboard's orders by status: every step an order moves through (Received, Accepted,
// In production, Shipped), with Cancelled beside them.
export function OrderFlow() {
  // Counted by the database, leaving out archived orders.
  const counts = useDashboardCounts();
  const waiting = loadingState([counts]);
  return <FlowSection>{waiting ?? <Flow counts={counts.data} main={FLOW_STATUSES} side={SIDE_STATUSES} />}</FlowSection>;
}

// A factory user's orders by status: only In production and Shipped, and only their factory's orders
// (the database returns no others to them).
export function FactoryOrderFlow() {
  const orders = useOrders();
  const waiting = loadingState([orders]);
  if (waiting) return <FlowSection>{waiting}</FlowSection>;
  const counts: FlowCounts = { order_statuses: {}, production_statuses: {} };
  for (const o of orders.data!) {
    if (o.archived_at || !FACTORY_FLOW_STATUSES.includes(o.order_status)) continue;
    counts.order_statuses[o.order_status] = (counts.order_statuses[o.order_status] ?? 0) + 1;
    if (o.order_status === "in_production") {
      const step = o.production_status ?? "not_started";
      counts.production_statuses[step] = (counts.production_statuses[step] ?? 0) + 1;
    }
  }
  return (
    <FlowSection>
      <Flow counts={counts} main={FACTORY_FLOW_STATUSES} className="pipe-two" />
    </FlowSection>
  );
}
