import type { ReactNode } from "react";
import { Link } from "react-router";
import { loadingState, OrderBadge } from "../../components/ui";
import { useMyOrderCounts, type OrderCounts } from "../../data/queries";
import { ORDER_STATUSES, orderListOf } from "../../lib/constants";
import { FACTORY_FLOW_STATUSES, FLOW_STATUSES, SIDE_STATUSES } from "./statusCounts";

type FlowCounts = Pick<OrderCounts, "order_statuses">;

// A card for each status with the number of orders in it now.
// side sits beside the main ones. Each card opens the page that lists its orders.
function Flow({ counts, main, side }: { counts?: FlowCounts; main: string[]; side?: string[] }) {
  const stage = (status: string) => {
    const content = (
      <>
        <OrderBadge status={status} />
        <span className="pipe-count" data-testid={`flow-count-${status}`}>
          {counts?.order_statuses[status] ?? 0}
        </span>
      </>
    );
    return (
      <Link to={`/${orderListOf({ order_status: status, archived_at: null })}`} className="card pipe-stage" key={status}>
        {content}
      </Link>
    );
  };
  return (
    <div className="pipeline">
      <div className="pipe-main">{main.map(stage)}</div>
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

// The admin Dashboard's orders by status: every step an order moves through, with Cancelled beside them.
export function OrderFlow() {
  // Counted by the database, leaving out archived orders; an admin's count covers every order.
  const counts = useMyOrderCounts();
  const waiting = loadingState([counts]);
  return <FlowSection>{waiting ?? <Flow counts={counts.data} main={FLOW_STATUSES} side={SIDE_STATUSES} />}</FlowSection>;
}

// A factory user's orders by status: from Sent to factory on, and only their factory's orders
// (the database counts no others for them).
export function FactoryOrderFlow() {
  const counts = useMyOrderCounts();
  const waiting = loadingState([counts]);
  return <FlowSection>{waiting ?? <Flow counts={counts.data} main={FACTORY_FLOW_STATUSES} />}</FlowSection>;
}

// A factory's orders by status, on its page: each step with its number, on the line of an order's steps, then Cancelled.
// New isn't shown: an order gets its factory when it's sent to it. Each opens that list with only this factory's
// orders. counts: from the database (useFactoryOrderCounts).
export function StatusCounts({ factoryId, counts }: { factoryId: string; counts: FlowCounts }) {
  return (
    <ul className="status-counts">
      {[...FACTORY_FLOW_STATUSES, "cancelled"].map((status) => {
        const n = counts.order_statuses[status] ?? 0;
        return (
          <li key={status} className={n ? undefined : "none"}>
            <Link to={`/${orderListOf({ order_status: status, archived_at: null })}?factory=${factoryId}`}>
              <strong data-testid={`flow-count-${status}`}>{n}</strong>
              <span>{ORDER_STATUSES[status]}</span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
