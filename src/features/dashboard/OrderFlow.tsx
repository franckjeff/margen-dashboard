import type { ReactNode } from "react";
import { Link } from "react-router";
import { loadingState, OrderBadge } from "../../components/ui";
import { useDashboardCounts, useMyOrderCounts, type Order, type OrderCounts } from "../../data/queries";
import { orderListOf, PRODUCTION_STATUSES } from "../../lib/constants";
import { FACTORY_FLOW_STATUSES, FACTORY_RECORD_STATUSES, FLOW_STATUSES, SIDE_STATUSES } from "./statusCounts";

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

type FlowCounts = Pick<OrderCounts, "order_statuses" | "production_statuses">;

// A card for each status with the number of orders in it now, In production broken down by production step.
// side sits beside the main ones. Each card opens the page that lists its orders; with factoryId, only that
// factory's orders on it.
function Flow({ counts, main, side, className, factoryId }: { counts?: FlowCounts; main: string[]; side?: string[]; className?: string; factoryId?: string }) {
  const stage = (status: string) => {
    const content = (
      <>
        <OrderBadge status={status} />
        <span className="pipe-count" data-testid={`flow-count-${status}`}>
          {counts?.order_statuses[status] ?? 0}
        </span>
        {status === "in_production" && <ProductionSteps counts={counts?.production_statuses ?? {}} />}
      </>
    );
    const list = `/${orderListOf({ order_status: status, archived_at: null })}`;
    return (
      <Link to={factoryId ? `${list}?factory=${factoryId}` : list} className="card pipe-stage" key={status}>
        {content}
      </Link>
    );
  };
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

// The admin Dashboard's orders by status: every step an order moves through (Received, Ready for prod,
// In production, Shipped), with Cancelled beside them.
export function OrderFlow() {
  // Counted by the database, leaving out archived orders.
  const counts = useDashboardCounts();
  const waiting = loadingState([counts]);
  return <FlowSection>{waiting ?? <Flow counts={counts.data} main={FLOW_STATUSES} side={SIDE_STATUSES} />}</FlowSection>;
}

// A factory user's orders by status: only In production and Shipped, and only their factory's orders
// (the database counts no others for them).
export function FactoryOrderFlow() {
  const counts = useMyOrderCounts();
  const waiting = loadingState([counts]);
  return <FlowSection>{waiting ?? <Flow counts={counts.data} main={FACTORY_FLOW_STATUSES} className="pipe-two" />}</FlowSection>;
}

// Counts a record's own orders (e.g. a factory's) the way the Dashboard does: by order status and, for orders in
// production, by production step. Archived orders aren't counted.
export function countOrders(orders: Pick<Order, "order_status" | "production_status" | "archived_at">[]): FlowCounts {
  const order_statuses: Record<string, number> = {};
  const production_statuses: Record<string, number> = {};
  for (const o of orders) {
    if (o.archived_at) continue;
    order_statuses[o.order_status] = (order_statuses[o.order_status] ?? 0) + 1;
    if (o.order_status === "in_production") {
      const step = o.production_status ?? "not_started";
      production_statuses[step] = (production_statuses[step] ?? 0) + 1;
    }
  }
  return { order_statuses, production_statuses };
}

// A factory's orders by status, on its page: Ready for prod, In production (by step) and Shipped, with Cancelled
// beside them. Received isn't shown: an order gets its factory once it's Ready for prod.
// Each card opens that list with only this factory's orders.
export function FactoryRecordFlow({ factoryId, orders }: { factoryId: string; orders: Order[] }) {
  return <Flow counts={countOrders(orders)} main={FACTORY_RECORD_STATUSES} side={["cancelled"]} className="pipe-three" factoryId={factoryId} />;
}
