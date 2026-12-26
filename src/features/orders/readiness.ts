import { andList } from "../../lib/format";
import { OPEN_ORDER_STATUSES } from "../../lib/constants";
import type { Order } from "../../data/queries";
import { failing, type Check } from "../../lib/checks";
import { deliveryMissing } from "./OrderDelivery";

// One thing checked before a New order is sent to a factory.
export type ReadinessCheck = Check;

// Whether a New order has everything a factory needs. The factory isn't one of them: Send to factory asks for it.
// The database counts the order's pieces and checks its organization's email (see the list_summaries migration).
export function readinessOf(order: Order): ReadinessCheck[] {
  const checks: (ReadinessCheck | false)[] = [
    {
      label: "Organization",
      ok: Boolean(order.organization_id),
      needed: true,
      missing: "No organization - Click Add organization under Order details.",
    },
    {
      label: "Items",
      ok: order.pieces > 0,
      needed: true,
      missing: "No items - Add the order's lines under Items.",
    },
    // No order reaches a factory without knowing where and to whom it ships; the database checks the same.
    {
      label: "Delivery details",
      ok: deliveryMissing(order).length === 0,
      needed: true,
      missing:
        deliveryMissing(order).length === 5
          ? "No delivery details - Click Add delivery details under Order delivery."
          : `Delivery details incomplete - Add the ${andList(deliveryMissing(order))} under Order delivery.`,
    },
    // The factory gives the estimated shipping date, so it's only checked once a factory is assigned.
    Boolean(order.factory_id) && {
      label: "Estimated shipping date",
      ok: Boolean(order.estimated_ship_date),
      needed: false,
      missing: "No estimated shipping date yet - The factory adds it.",
    },
    // The email is only checked once there's an organization to email. Needed: without it the club gets no emails
    // about its order.
    Boolean(order.organization_id) && {
      label: "Organization email",
      ok: order.has_contact_email,
      needed: true,
      missing: "The organization has no default contact with an email, so it won't get any emails about this order - Add one under Contacts on its page.",
    },
  ];
  return checks.filter((c): c is ReadinessCheck => Boolean(c));
}

export const isReady = (checks: ReadinessCheck[]) => checks.every((c) => c.ok || !c.needed);

// The order lists' warning sign: the same checks as the order page, failing ones only, on orders still under way
// (from New to In production, not archived).
export const listWarnings = (order: Order): ReadinessCheck[] =>
  OPEN_ORDER_STATUSES.includes(order.order_status) && !order.archived_at ? failing(readinessOf(order)) : [];
