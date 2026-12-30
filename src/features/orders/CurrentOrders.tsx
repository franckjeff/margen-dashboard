import { useState } from "react";
import { Link } from "react-router";
import type { Order } from "../../data/queries";
import { OPEN_ORDER_STATUSES, ORDER_STATUSES } from "../../lib/constants";
import { formatDay } from "../../lib/format";
import { ORDER_STEPS } from "../../lib/statusFlow";

// The orders still being worked on, each with how far it is, at the top of an organization's and a factory's page.

export const isCurrent = (o: Pick<Order, "order_status" | "archived_at">) => !o.archived_at && OPEN_ORDER_STATUSES.includes(o.order_status);

// What each step waits for.
const NEXT: Record<string, string> = {
  new: "Not sent to a factory yet",
  sent_to_factory: "Waiting for its job sheet or PI to be approved",
  factory_accepted: "Waiting for its artwork to be approved",
  artwork_approved: "Ready for production",
};

// The steps MARGEN's approval holds up, shown in amber.
const WAITS = ["sent_to_factory", "factory_accepted"];

// How many show before "Show all".
const FIRST = 6;

// about: what to say beside the order ID, such as its factory on an organization's page.
export function CurrentOrders({ orders, about }: { orders: Order[]; about: (o: Order) => string | null | undefined }) {
  const [all, setAll] = useState(false);
  return (
    <>
      <ul className="current-orders">
        {(all ? orders : orders.slice(0, FIRST)).map((o) => {
          const at = ORDER_STEPS.indexOf(o.order_status);
          return (
            <li key={o.id}>
              <div className="current-order-name">
                <Link to={`/customs/${o.id}`}>{o.margen_order_id}</Link>
                <span className="muted">{about(o)}</span>
              </div>
              <div className="step-bar" aria-hidden="true">
                {ORDER_STEPS.map((s, i) => (
                  <span key={s} className={i < at ? "done" : i === at ? "now" : undefined} />
                ))}
              </div>
              <div className="current-order-state">
                <strong>{ORDER_STATUSES[o.order_status]}</strong>
                <span className={WAITS.includes(o.order_status) ? "warn-text" : "muted"}>{NEXT[o.order_status] ?? (o.estimated_ship_date ? `Should ship ${formatDay(o.estimated_ship_date)}` : "No estimated shipping date yet")}</span>
              </div>
            </li>
          );
        })}
      </ul>
      {!all && orders.length > FIRST && (
        <button type="button" className="link-button" onClick={() => setAll(true)}>
          Show all {orders.length}
        </button>
      )}
    </>
  );
}
