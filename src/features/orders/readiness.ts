import type { Order } from "../../data/queries";
import { failing, type Check } from "../../lib/checks";

// One thing checked before a Received order is accepted.
export type ReadinessCheck = Check;

// Whether a Received order seems to have everything it needs to be Accepted. The factory isn't one of
// them: it is assigned once the order is Accepted, which starts production.
// The database counts the order's pieces and checks its organization's email (see the list_summaries migration).
export function readinessOf(order: Order): ReadinessCheck[] {
  const checks: (ReadinessCheck | false)[] = [
    {
      label: "Organization",
      ok: Boolean(order.organization_id),
      needed: true,
      missing: "No organization: choose who the order is for (Edit).",
    },
    {
      label: "Items",
      ok: order.pieces > 0,
      needed: true,
      missing: "No items: add the order's lines under Items.",
    },
    // The factory gives the estimated shipping date, so it's only checked once a factory is assigned.
    Boolean(order.factory_id) && {
      label: "Estimated shipping date",
      ok: Boolean(order.estimated_ship_date),
      needed: false,
      missing: "No estimated shipping date yet: the factory adds it.",
    },
    // The email is only checked once there's an organization to email. Needed: without it the club gets no emails
    // about its order (accepted, shipped).
    Boolean(order.organization_id) && {
      label: "Organization email",
      ok: order.has_contact_email,
      needed: true,
      missing: "The organization has no default contact with an email, so it won't get any emails about this order: add one under Contacts on its page.",
    },
  ];
  return checks.filter((c): c is ReadinessCheck => Boolean(c));
}

export const isReady = (checks: ReadinessCheck[]) => checks.every((c) => c.ok || !c.needed);

// The order lists' warning sign: the same checks as the order page, failing ones only, on orders still under way
// (Received, Accepted or In production, not archived).
const UNDER_WAY = ["received", "accepted", "in_production"];
export const listWarnings = (order: Order): ReadinessCheck[] =>
  UNDER_WAY.includes(order.order_status) && !order.archived_at ? failing(readinessOf(order)) : [];
