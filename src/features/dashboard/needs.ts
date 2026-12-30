import type { Order, Task } from "../../data/queries";
import { formatDay } from "../../lib/format";
import type { Approvals } from "../orders/OrderApprovals";
import { documentLabel } from "../orders/OrderApprovals";
import { isReady, readinessOf } from "../orders/readiness";
import { dueGroup, isToReview, localDay } from "../tasks/tasks";

// What the Dashboard's Needs you lists: worked out here, drawn in NeedsYou.tsx.

// An order's step that waits for a file to be approved, if it's at one.
export const approvalStep = (o: Pick<Order, "order_status">) =>
  o.order_status === "sent_to_factory" ? ("document" as const) : o.order_status === "factory_accepted" ? ("artwork" as const) : null;

export type DashboardOrder = Order & { needed_by: string | null };

// What an order needs from whoever's reading, with the button's words; "waiting" when it's the other side's turn (the
// factory's for an admin, MARGEN's for a factory); null when nothing's pending, such as an order being made.
export function orderNeed(o: DashboardOrder, reader: "admin" | "factory", approvals?: Approvals | null, today = localDay()): { text: string; action: string } | "waiting" | null {
  const admin = reader === "admin";
  const step = approvalStep(o);
  if (step) {
    const what = step === "artwork" ? "artwork" : documentLabel(approvals);
    const added = Boolean(approvals?.[step]?.files.length);
    if (admin) return added ? { text: `${what[0].toUpperCase()}${what.slice(1)} to approve`, action: "Review" } : "waiting";
    return added ? "waiting" : { text: `Add your ${what}`, action: "Open" };
  }
  if (o.order_status === "new") return !admin ? null : isReady(readinessOf(o)) ? { text: "New, ready to send", action: "Choose a factory" } : { text: "New, not complete yet", action: "Complete it" };
  if (o.order_status === "artwork_approved") return admin ? "waiting" : { text: "Ready for you to start production", action: "Open" };
  if (o.order_status !== "in_production") return null;
  if (o.estimated_ship_date && o.estimated_ship_date < today) return { text: `Should have shipped ${formatDay(o.estimated_ship_date)}`, action: "Open" };
  return !admin && !o.estimated_ship_date ? { text: "Add its estimated shipping date", action: "Open" } : null;
}

// This person's open tasks: designs sent to them to review, designs sent back to them, the late ones, and what comes
// next. Each task is in one group only.
export function taskNeeds(tasks: Task[], userId: string, today = localDay()) {
  const mine = tasks.filter((t) => t.assignee_id === userId && t.status !== "done");
  const review = mine.filter((t) => isToReview(t, userId));
  const changes = mine.filter((t) => !review.includes(t) && t.design?.state === "changes_requested" && t.design.designer_id === userId);
  const rest = mine.filter((t) => !review.includes(t) && !changes.includes(t));
  return {
    review,
    changes,
    late: rest.filter((t) => dueGroup(t, today) === "overdue"),
    soon: rest.filter((t) => ["today", "week"].includes(dueGroup(t, today))),
    others: rest.filter((t) => ["later", "none"].includes(dueGroup(t, today))),
  };
}
