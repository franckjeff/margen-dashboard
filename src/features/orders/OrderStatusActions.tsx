import { useState } from "react";
import { useConfirm } from "../../components/Confirm";
import { todayIso } from "../../components/DatePicker";
import { Dialog } from "../../components/Dialog";
import { useNotice } from "../../components/Notice";
import { FormButtons, Needed, StatusSelect } from "../../components/ui";
import { NotChanged, expectRows, useDbAction } from "../../data/mutations";
import { type Order, useFactories } from "../../data/queries";
import { failing } from "../../lib/checks";
import { ORDER_STATUSES } from "../../lib/constants";
import type { TablesUpdate } from "../../lib/database.types";
import { formatDay } from "../../lib/format";
import { formValues } from "../../lib/forms";
import { nextOrderStep, orderStatusChoices, orderStatusLabels } from "../../lib/statusFlow";
import { isDuplicate, supabase, unwrap } from "../../lib/supabase";
import { ApprovalButton, ApprovalDialog } from "./OrderApprovals";
import { readinessOf } from "./readiness";

// Fields changed in place: the status, factory and archiving from an order page's header, or in the factory's Orders list.
// "archived" takes any value to archive the order now, or "" to bring it back. Choosing a factory for a New order sends
// it there: the database sets the status.
type QuickField = "order_status" | "factory_id" | "factory_order_id" | "estimated_ship_date" | "archived";

const QUICK_CHANGES: Record<QuickField, (value: string) => TablesUpdate<"orders">> = {
  factory_order_id: (value) => ({ factory_order_id: value.trim() || null }),
  order_status: (value) => ({ order_status: value }),
  factory_id: (value) => ({ factory_id: value || null }),
  estimated_ship_date: (value) => ({ estimated_ship_date: value || null }),
  archived: (value) => ({ archived_at: value ? new Date().toISOString() : null }),
};

export function useSetOrderField(order: Order) {
  const factories = useFactories();
  const label = `order ${order.margen_order_id}`;
  const factoryName = (id: string) => factories.data?.find((f) => f.id === id)?.name ?? "the factory";
  return useDbAction({
    tables: ["orders"],
    run: async ({ field, value }: { field: QuickField; value: string }) => {
      const changes = QUICK_CHANGES[field](value);
      try {
        expectRows(
          unwrap(await supabase.from("orders").update(changes).eq("id", order.id).select("id")),
          `${label} wasn't changed. You may not have permission.`,
        );
      } catch (error) {
        // Factory order IDs are unique.
        if (field === "factory_order_id" && isDuplicate(error)) throw new NotChanged(`Another order already has the factory order ID ${value.trim()}.`);
        throw error;
      }
    },
    success: ({ field, value }) => {
      const id = order.margen_order_id;
      if (field === "factory_order_id")
        return value.trim() ? `Order ${id}'s factory order ID is now ${value.trim()}.` : `Removed the factory order ID of order ${id}.`;
      if (field === "order_status") return `Order ${id} is now ${ORDER_STATUSES[value]}.`;
      if (field === "archived") return value ? `Archived order ${id}.` : `Order ${id} is no longer archived.`;
      if (field === "estimated_ship_date")
        return value ? `Order ${id} is estimated to ship on ${formatDay(value)}.` : `Removed the estimated shipping date of order ${id}.`;
      return `Sent order ${id} to ${factoryName(value)}.`;
    },
    failure: () => `Couldn't change ${label}`,
  });
}

// The status controls at the top of an order page, the same as on every record: the next-step button, then a Status menu
// for any other move. The job sheet or PI, and the artwork, are added and approved from the same button.
export function OrderStatusActions({ order, admin }: { order: Order; admin: boolean }) {
  const { change, openApproval, dialog, busy } = useStatusChange(order, admin);
  const step = nextOrderStep(order, admin);
  return (
    <>
      {step ? (
        <button type="button" className="primary step-button" disabled={busy} onClick={() => change(step.to)}>
          {step.label}
        </button>
      ) : (
        <ApprovalButton order={order} admin={admin} onOpen={openApproval} />
      )}
      <StatusSelect
        name="Order status"
        value={order.order_status}
        labels={orderStatusLabels(order, admin)}
        disabled={busy || orderStatusChoices(order, admin).length < 2}
        onChange={change}
      />
      {dialog}
    </>
  );
}

// Changing an order's status, from its page or the factory's list. Most steps ask for something first: the factory to
// send it to, the file to approve, the shipping details.
export function useStatusChange(order: Order, admin: boolean) {
  const setField = useSetOrderField(order);
  const ask = useConfirm();
  const { notify } = useNotice();
  const [asking, setAsking] = useState<string | null>(null);
  const id = order.margen_order_id;
  const now = order.order_status;

  // An incomplete order isn't sent: say what's missing, and show the checklist.
  const send = () => {
    const missing = failing(readinessOf(order)).filter((c) => c.needed);
    if (!missing.length) return setAsking("send");
    notify("error", `Order ${id} can't be sent to a factory yet. Missing: ${missing.map((c) => c.label.toLowerCase()).join(", ")}.`);
    document.querySelector("[aria-label='Ready to send?']")?.scrollIntoView({ behavior: "smooth", block: "center" });
  };
  const change = async (to: string) => {
    if (to === "sent_to_factory" && now === "new") return send();
    if ((to === "factory_accepted" && now === "sent_to_factory") || (to === "artwork_approved" && now === "factory_accepted")) return setAsking("approval");
    if (to === "shipped") return setAsking("ship");
    if (to === "cancelled" && !(await ask(`Cancel order ${id}?\n\nIt moves to Archived, and its status can't change after that.`))) return;
    if (to === "new" && !(await ask(`Take order ${id} back from ${order.factory?.name ?? "its factory"}?\n\nIt becomes New again, and the factory no longer sees it.`))) return;
    if (to === "factory_accepted" && !(await ask(`Take order ${id} back to Accepted?\n\nIts artwork will need approving again.`))) return;
    if (to === "sent_to_factory" && !(await ask(`Take order ${id} back to Sent to factory?\n\nIts job sheet or PI, and its artwork, will need approving again.`))) return;
    setField.mutate({ field: "order_status", value: to });
  };

  const close = () => setAsking(null);
  const dialog =
    asking === "send" ? (
      <SendToFactory order={order} onClose={close} setField={setField} />
    ) : asking === "approval" ? (
      <ApprovalDialog order={order} admin={admin} onClose={close} />
    ) : asking === "ship" ? (
      <ShipOrder order={order} onClose={close} />
    ) : null;
  return { change, openApproval: () => setAsking("approval"), dialog, busy: setField.isPending };
}

// Marks an order Shipped with its shipping details, all needed: the actual shipping date (today to start with), the
// shipping method and the tracker. The database refuses Shipped without them too, for admins and factories alike.
function ShipOrder({ order, onClose }: { order: Order; onClose: () => void }) {
  const id = order.margen_order_id;
  const ship = useDbAction({
    tables: ["orders"],
    run: async (changes: TablesUpdate<"orders">) =>
      expectRows(
        unwrap(await supabase.from("orders").update(changes).eq("id", order.id).select("id")),
        `Order ${id} wasn't changed. You may not have permission.`,
      ),
    success: () => `Order ${id} is now Shipped.`,
    failure: () => `Couldn't mark order ${id} Shipped`,
  });
  return (
    <Dialog title="Mark shipped" onClose={onClose}>
      <form
        className="stack"
        onSubmit={(event) => {
          const v = formValues(event);
          ship.mutate(
            {
              order_status: "shipped",
              actual_ship_date: v.actual_ship_date,
              shipping_method: v.shipping_method.trim(),
              tracking_number: v.tracking_number.trim(),
            },
            { onSuccess: onClose },
          );
        }}
      >
        <p className="muted small">How and when order {id} went. The club sees them on its order.</p>
        <label>
          <Needed>Actual shipping date</Needed>
          <input type="date" name="actual_ship_date" required defaultValue={order.actual_ship_date ?? todayIso()} />
        </label>
        <label>
          <Needed>Shipping method</Needed>
          <input name="shipping_method" required autoComplete="off" defaultValue={order.shipping_method ?? ""} placeholder="e.g. DHL Express, sea freight" />
        </label>
        <label>
          <Needed>Tracker</Needed>
          <input name="tracking_number" required autoComplete="off" defaultValue={order.tracking_number ?? ""} placeholder="Tracking number or link" />
        </label>
        <FormButtons label="Mark shipped" cancel={onClose} busy={ship.isPending} />
      </form>
    </Dialog>
  );
}

// Picks the factory a complete New order goes to.
function SendToFactory({ order, onClose, setField }: { order: Order; onClose: () => void; setField: ReturnType<typeof useSetOrderField> }) {
  const factories = useFactories();
  return (
    <Dialog title="Send to factory" onClose={onClose}>
      <form
        className="stack"
        onSubmit={(event) => {
          const v = formValues(event);
          setField.mutate({ field: "factory_id", value: v.factory_id }, { onSuccess: onClose });
        }}
      >
        <p className="muted small">The factory sees order {order.margen_order_id} from now on, and gets an email about it.</p>
        <label>
          <Needed>Factory</Needed>
          <select name="factory_id" required key={factories.data ? "ready" : "loading"} defaultValue="">
            <option value="" disabled>
              Choose a factory
            </option>
            {factories.data?.map((f) => (
              <option key={f.id} value={f.id}>
                {f.name}
              </option>
            ))}
          </select>
        </label>
        <FormButtons label="Send to factory" cancel={onClose} busy={setField.isPending} />
      </form>
    </Dialog>
  );
}
