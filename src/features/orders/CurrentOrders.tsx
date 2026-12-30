import { useState } from "react";
import { Link } from "react-router";
import type { Order } from "../../data/queries";
import { CLUB_STATUSES, OPEN_ORDER_STATUSES, ORDER_STATUSES, clubStatus } from "../../lib/constants";
import { formatDay } from "../../lib/format";
import { ORDER_STEPS } from "../../lib/statusFlow";

// The orders still being worked on, each with how far it is, at the top of an organization's and a factory's page.

export const isCurrent = (o: Pick<Order, "order_status" | "archived_at">) => !o.archived_at && OPEN_ORDER_STATUSES.includes(o.order_status);

type Reader = "admin" | "factory" | "club";

// What an order waits for, for who's reading: amber when it's theirs to do.
export function orderState(o: Pick<Order, "order_status" | "estimated_ship_date">, reader: Reader): { label: string; next: string; waits: boolean } {
  const ships = o.estimated_ship_date ? `Should ship ${formatDay(o.estimated_ship_date)}` : "";
  // Clubs see three steps, and nothing about the factory.
  if (reader === "club") {
    const status = clubStatus(o.order_status);
    return { label: CLUB_STATUSES[status], next: ships || (status === "new" ? "MARGEN is checking it" : "No estimated shipping date yet"), waits: false };
  }
  const label = ORDER_STATUSES[o.order_status];
  const factory = reader === "factory";
  switch (o.order_status) {
    case "new":
      return { label, next: "Not sent to a factory yet", waits: false };
    case "sent_to_factory":
      return { label, next: "Waiting for its job sheet or PI to be approved", waits: !factory };
    case "factory_accepted":
      return { label, next: "Waiting for its artwork to be approved", waits: !factory };
    case "artwork_approved":
      return { label, next: factory ? "Ready for you to start production" : "Ready for production", waits: factory };
    default:
      return { label, next: ships || (factory ? "Add its estimated shipping date" : "No estimated shipping date yet"), waits: factory && !ships };
  }
}

const CLUB_STEPS = ["new", "in_production", "shipped"];

// How many show before "Show all".
const FIRST = 6;

// about: what to say beside the order ID, such as its factory on an organization's page.
export function CurrentOrders({ orders, about, reader = "admin" }: { orders: Order[]; about: (o: Order) => string | null | undefined; reader?: Reader }) {
  const steps = reader === "club" ? CLUB_STEPS : ORDER_STEPS;
  const [all, setAll] = useState(false);
  return (
    <>
      <ul className="current-orders">
        {(all ? orders : orders.slice(0, FIRST)).map((o) => {
          const at = steps.indexOf(reader === "club" ? clubStatus(o.order_status) : o.order_status);
          const state = orderState(o, reader);
          return (
            <li key={o.id}>
              <div className="current-order-name">
                <Link to={`/customs/${o.id}`}>{o.margen_order_id}</Link>
                <span className="muted">{about(o)}</span>
              </div>
              <div className="step-bar" aria-hidden="true">
                {steps.map((s, i) => (
                  <span key={s} className={i < at ? "done" : i === at ? "now" : undefined} />
                ))}
              </div>
              <div className="current-order-state">
                <strong>{state.label}</strong>
                <span className={state.waits ? "warn-text" : "muted"}>{state.next}</span>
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
