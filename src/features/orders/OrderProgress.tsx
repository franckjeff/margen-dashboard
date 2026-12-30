import type { ReactNode } from "react";
import { useSignedIn } from "../../auth/AuthProvider";
import { todayIso } from "../../components/DatePicker";
import { type Order, type OrderEvent, useOrderHistory } from "../../data/queries";
import { CLUB_STATUSES, ORDER_STATUSES, clubStatus } from "../../lib/constants";
import { formatDate, formatDay, plural } from "../../lib/format";
import { ORDER_STEPS } from "../../lib/statusFlow";
import { type Approvals, documentLabel, useOrderApprovals } from "./OrderApprovals";
import { OrderDelivery } from "./OrderDelivery";
import { OrDash } from "../../components/ui";
import { OrderAddons, Tracker, detail, showsFactoryOrderId } from "./orderParts";
import { RaceText } from "./OrderRace";
import { isReady, readinessOf } from "./readiness";

// The top of an order's page: its steps as a line, from New to Shipped, then when it's needed, its details and where it
// goes. Admins, factories and clubs each see it with what they're allowed to know.

type Viewer = "admin" | "factory" | "club";
// waits: someone has to act for the order to move on. warn: something to look at on a step already done.
export type Step = { key: string; label: string; state: "done" | "current" | "later"; note?: string; waits?: boolean; warn?: string };

const capital = (text: string) => text[0].toUpperCase() + text.slice(1);

// The day an order last moved to a status, from its history, which only admins read.
const movedOn = (history: OrderEvent[] | undefined, status: string) =>
  history?.find((e) => e.changes.order_status?.to === status)?.changed_at ?? null;

// The files added after an approval, which it doesn't cover. Older versions left out of it aren't new.
const addedAfter = ({ files, approved }: Approvals["document"]) =>
  approved ? files.filter((f) => f.added_at > approved.at && !approved.files.some((a) => a.item_id === f.item_id)).length : 0;

export function stepsOf(order: Order, viewer: Viewer, approvals?: Approvals | null, history?: OrderEvent[]): Step[] {
  const shippedNote =
    order.order_status === "shipped"
      ? order.actual_ship_date
        ? formatDay(order.actual_ship_date)
        : undefined
      : order.estimated_ship_date
        ? `Expected ${formatDay(order.estimated_ship_date)}`
        : "No estimated date yet";

  // A club sees three steps; the ones in between are MARGEN's and the factory's.
  if (viewer === "club") {
    const keys = ["new", "in_production", "shipped"];
    const at = keys.indexOf(clubStatus(order.order_status));
    return keys.map((key, n) => ({
      key,
      label: CLUB_STATUSES[key],
      state: n < at || order.order_status === "shipped" ? "done" : n === at ? "current" : "later",
      note: key === "new" ? formatDate(order.created_at) : key === "shipped" ? shippedNote : n === at ? "Being made" : undefined,
    }));
  }

  // The line highlights what the order is waiting for: an Accepted order waits for its artwork. In production is under
  // way until it ships.
  const now = ORDER_STEPS.indexOf(order.order_status);
  const current = order.order_status === "shipped" ? ORDER_STEPS.length : order.order_status === "in_production" ? now : now + 1;
  const document = documentLabel(approvals);
  const day = (status: string) => {
    const at = movedOn(history, status);
    return at ? formatDate(at) : undefined;
  };

  // A file to approve: waiting for the factory to add it, or for MARGEN to approve it.
  const approval = (step: "document" | "artwork", what: string): Partial<Step> => {
    const files = approvals?.[step]?.files.length;
    if (!approvals) return {};
    if (files) return { note: viewer === "admin" ? `${capital(what)} to approve` : "Waiting for MARGEN's approval", waits: true };
    return { note: viewer === "admin" ? (step === "document" ? `Waiting for the ${what}` : "Waiting for the factory") : `Add your ${what}`, waits: true };
  };
  const approved = (step: "document" | "artwork", what: string): Partial<Step> => {
    const state = approvals?.[step];
    if (!state?.approved) return {};
    const added = addedAfter(state);
    return {
      note: `${what} by ${state.approved.by ?? "MARGEN"}, ${formatDate(state.approved.at)}`,
      warn: added ? (added === 1 ? "1 new file isn't approved" : `${added} new files aren't approved`) : undefined,
    };
  };

  const more: Record<string, (state: Step["state"]) => Partial<Step>> = {
    new: () => ({ note: formatDate(order.created_at) }),
    sent_to_factory: (state) =>
      state === "done" ? { note: order.sent_to_factory_at ? formatDate(order.sent_to_factory_at) : undefined } : viewer === "admin" ? { note: isReady(readinessOf(order)) ? "Ready to send" : "Not complete yet", waits: true } : {},
    factory_accepted: (state) => (state === "done" ? approved("document", `${capital(document)} approved`) : state === "current" ? approval("document", document) : {}),
    artwork_approved: (state) => (state === "done" ? approved("artwork", "Approved") : state === "current" ? approval("artwork", "artwork") : {}),
    in_production: (state) =>
      state === "later"
        ? {}
        : state === "done"
          ? { note: day("in_production") }
          : order.order_status === "in_production"
            ? { note: day("in_production") ? `Since ${day("in_production")}` : "Being made" }
            : { note: viewer === "admin" ? "Waiting for the factory to start" : "Ready to start", waits: true },
    shipped: () => ({ note: shippedNote }),
  };
  return ORDER_STEPS.map((key, n) => {
    const state = n < current ? "done" : n === current ? "current" : "later";
    return { key, label: key === "artwork_approved" ? "Artwork" : ORDER_STATUSES[key], state, ...more[key](state) };
  });
}

const STATE_NAMES = { done: "Done", current: "Now", later: "Later" };

// "In 24 days", counted from today, for the day an order is needed.
export function daysAway(day: string, today = todayIso()): string {
  const n = Math.round((Date.parse(`${day}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86400000);
  if (n === 0) return "Today";
  if (n === 1) return "Tomorrow";
  return n > 0 ? `In ${n} days` : `${plural(-n, "day")} ago`;
}

export function OrderProgress({ order, children }: { order: Order; children: ReactNode }) {
  const { role } = useSignedIn();
  const viewer: Viewer = role === "admin" || role === "factory" ? role : "club";
  return (
    <section className="card order-progress" aria-label="Progress and details">
      {order.order_status === "cancelled" ? (
        <p className="order-cancelled">This order was cancelled.</p>
      ) : viewer === "club" ? (
        <StepLine steps={stepsOf(order, viewer)} />
      ) : viewer === "admin" ? (
        <AdminSteps order={order} />
      ) : (
        <FactorySteps order={order} />
      )}
      <div className="order-facts">{children}</div>
    </section>
  );
}

function AdminSteps({ order }: { order: Order }) {
  const approvals = useOrderApprovals(order).data;
  const history = useOrderHistory(order.id).data;
  return <StepLine steps={stepsOf(order, "admin", approvals, history)} />;
}

function FactorySteps({ order }: { order: Order }) {
  return <StepLine steps={stepsOf(order, "factory", useOrderApprovals(order).data)} />;
}

function StepLine({ steps }: { steps: Step[] }) {
  return (
    <ol className="step-line">
      {steps.map((s) => (
        <li key={s.key} className={s.state} aria-current={s.state === "current" ? "step" : undefined}>
          <span className="step-dot" aria-hidden="true" />
          <div>
            <strong>
              {s.label}
              <span className="sr-only"> ({STATE_NAMES[s.state]})</span>
            </strong>
            {s.note && <span className={s.waits ? "step-note waits" : "step-note"}>{s.note}</span>}
            {s.warn && <span className="step-note waits">{s.warn}</span>}
          </div>
        </li>
      ))}
    </ol>
  );
}

// The three columns under the line. action: what changes the details, for admins.
export function OrderFacts({ order, action, linkEvent = false, factoryId = false, canEditDelivery = false }: { order: Order; action?: ReactNode; linkEvent?: boolean; factoryId?: boolean; canEditDelivery?: boolean }) {
  const shipped = order.order_status === "shipped";
  // Before it ships these are normally empty; one filled in ahead of time still shows.
  const shipping = (shipped || order.actual_ship_date || order.shipping_method || order.tracking_number) && (
    <>
      {!shipped && order.actual_ship_date && detail("Shipping date", formatDay(order.actual_ship_date))}
      {detail("Shipping method", <OrDash>{order.shipping_method}</OrDash>)}
      {detail("Tracker", <Tracker value={order.tracking_number} />)}
    </>
  );
  const open = !shipped && order.order_status !== "cancelled";
  const late = open && Boolean(order.needed_by && order.needed_by < todayIso());
  return (
    <>
      <div>
        <h3>{shipped ? "Shipped" : "Needed by"}</h3>
        {shipped ? (
          <p className="big-day">{order.actual_ship_date ? formatLongDay(order.actual_ship_date) : "No date"}</p>
        ) : (
          <>
            <p className={order.needed_by ? "big-day" : "muted"}>{order.needed_by ? formatLongDay(order.needed_by) : "No date given"}</p>
            {open && order.needed_by && <p className={late ? "warn-text" : "muted"}>{daysAway(order.needed_by)}</p>}
          </>
        )}
        {(shipping || shipped) && (
          <dl className="facts">
            {shipping}
            {shipped && order.needed_by && detail("Needed by", formatDay(order.needed_by))}
          </dl>
        )}
      </div>
      <div>
        <div className="fact-head">
          <h3>Details</h3>
          {action}
        </div>
        <dl className="facts">
          {factoryId && showsFactoryOrderId(order) && detail("Factory order ID", order.factory_order_id ?? <span className="muted">Not given yet</span>)}
          {detail("Race", order.race_name || order.race_date ? <RaceText order={order} linkEvent={linkEvent} /> : <span className="muted">None</span>)}
          {detail("Add-ons", order.addon_ids?.length ? <OrderAddons order={order} /> : <span className="muted">None</span>)}
        </dl>
      </div>
      <div>
        <OrderDelivery order={order} canEdit={canEditDelivery} />
      </div>
    </>
  );
}

const formatLongDay = (day: string) => new Date(`${day}T00:00:00`).toLocaleDateString(undefined, { year: "numeric", month: "long", day: "numeric" });
