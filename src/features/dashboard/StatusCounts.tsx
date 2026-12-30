import { Link } from "react-router";
import type { OrderCounts } from "../../data/queries";
import { ORDER_STATUSES, orderListOf } from "../../lib/constants";
import { ORDER_STEPS } from "../../lib/statusFlow";

// A factory's orders by status, on its page and its users' Dashboard: each step with its number, then Cancelled. New
// isn't shown: an order gets its factory when it's sent to it. Each opens that list, with only this factory's orders.
export function StatusCounts({ factoryId, counts }: { factoryId?: string; counts: Pick<OrderCounts, "order_statuses"> }) {
  return (
    <ul className="status-counts">
      {[...ORDER_STEPS.filter((s) => s !== "new"), "cancelled"].map((status) => {
        const n = counts.order_statuses[status] ?? 0;
        return (
          <li key={status} className={n ? undefined : "none"}>
            <Link to={`/${orderListOf({ order_status: status, archived_at: null })}${factoryId ? `?factory=${factoryId}` : ""}`}>
              <strong data-testid={`flow-count-${status}`}>{n}</strong>
              <span>{ORDER_STATUSES[status]}</span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
