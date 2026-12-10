import type { Order } from "../../data/queries";
import { failing, type Check } from "../../lib/checks";
import { deliveryMissing } from "./OrderDelivery";

// One thing checked before a Received order is marked Ready for prod.
export type ReadinessCheck = Check;

// Whether a Received order seems to have everything it needs to be Ready for prod. The factory isn't one of
// them: it is assigned once the order is Ready for prod, which starts production.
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
    // about its order (ready for prod, shipped).
    Boolean(order.organization_id) && {
      label: "Organization email",
      ok: order.has_contact_email,
      needed: true,
      missing: "The organization has no default contact with an email, so it won't get any emails about this order - Add one under Contacts on its page.",
    },
  ];
  return checks.filter((c): c is ReadinessCheck => Boolean(c));
}

// "phone", "phone and city", "recipient, phone and city".
const andList = (words: string[]) => (words.length > 1 ? `${words.slice(0, -1).join(", ")} and ${words.at(-1)}` : words.join(""));

export const isReady = (checks: ReadinessCheck[]) => checks.every((c) => c.ok || !c.needed);

// The order lists' warning sign: the same checks as the order page, failing ones only, on orders still under way
// (Received, Ready for prod or In production, not archived).
const UNDER_WAY = ["received", "accepted", "in_production"];
export const listWarnings = (order: Order): ReadinessCheck[] =>
  UNDER_WAY.includes(order.order_status) && !order.archived_at ? failing(readinessOf(order)) : [];
