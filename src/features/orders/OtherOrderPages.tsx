import { OrDash } from "../../components/ui";
import { expectRows, useDbAction } from "../../data/mutations";
import type { Order } from "../../data/queries";
import type { TablesUpdate } from "../../lib/database.types";
import { formatDate } from "../../lib/format";
import { formValues } from "../../lib/forms";
import { supabase, unwrap } from "../../lib/supabase";
import { OrderPrice } from "../prices/OrderPrice";
import { ApprovalLines } from "./OrderApprovals";
import { OrderDelivery } from "./OrderDelivery";
import { OrderFiles } from "./OrderFiles";
import { OrderLines } from "./OrderLines";
import { neededByAndRace } from "./OrderRace";
import { OrderStatusActions } from "./OrderStatusActions";
import { OrderAddons, OrderNotes, OrderStatus, OrdersBackLink, ShippingFields, archivedNote, detail, shippingDetails, shippingKey, shippingRow, showsFactoryOrderId } from "./orderParts";

// An order's page as its factory and its club see it.

// The factory's shipping form: both dates, the method and the tracker, saved together.
function ShippingForm({ order }: { order: Order }) {
  const id = order.margen_order_id;
  const save = useDbAction({
    tables: ["orders"],
    run: async (changes: TablesUpdate<"orders">) =>
      expectRows(
        unwrap(await supabase.from("orders").update(changes).eq("id", order.id).select("id")),
        `Order ${id} wasn't changed. You may not have permission.`,
      ),
    success: () => `Saved the shipping details of order ${id}.`,
    failure: () => `Couldn't save the shipping details of order ${id}`,
  });
  return (
    <>
      <h2>Shipping</h2>
      <form
        className="stack"
        onSubmit={(event) => {
          const v = formValues(event);
          save.mutate(shippingRow(v));
        }}
      >
        {order.order_status !== "shipped" && (
          <p className="muted small">
            Marking the order Shipped asks for the actual shipping date, the shipping method and the tracker. You can fill
            them in here ahead of time.
          </p>
        )}
        <ShippingFields order={order} shipped={order.order_status === "shipped"} />
        <div className="form-actions">
          <button type="submit" className="primary" disabled={save.isPending}>
            {save.isPending ? "Saving…" : "Save changes"}
          </button>
        </div>
      </form>
    </>
  );
}

// What a factory user sees: the order's details and items, with no club details. They can change
// its own steps of the status and the shipping details, and nothing else; the database enforces that too.
export function FactoryOrderPage({ order }: { order: Order }) {
  return (
    <>
      <OrdersBackLink order={order} />
      <div className="page-head">
        <div className="title-block">
          <h1>
            <span className="mono">{order.margen_order_id}</span> <OrderStatus order={order} />
          </h1>
          {(showsFactoryOrderId(order) || archivedNote(order)) && (
            <p className="muted">
              {showsFactoryOrderId(order) && (order.factory_order_id ? `Factory order ${order.factory_order_id}` : "No factory order ID yet")}
              {archivedNote(order)}
            </p>
          )}
        </div>
        <OrderStatusActions order={order} admin={false} />
      </div>
      {/* One full-width card per row: the details read across, the items and history below. */}
      <div className="detail-grid stacked titles-outside">
        <section className="card section half">
          <h2>Order details</h2>
          <dl className="details across">
            {detail("Margen order ID", order.margen_order_id, "mono")}
            {showsFactoryOrderId(order) && detail("Factory order ID", <OrDash>{order.factory_order_id}</OrDash>, "mono")}
            <ApprovalLines order={order} />
            {detail("Add-ons", <OrderAddons order={order} />)}
            {neededByAndRace(order, detail)}
            {detail("Added", formatDate(order.created_at))}
          </dl>
        </section>
        <section className="card section half">
          <OrderDelivery order={order} canEdit={false} />
        </section>
        <section className="card section">
          <OrderLines order={order} canEdit={false} />
        </section>
        <section className="card section half">
          <OrderFiles order={order} />
        </section>
        <section className="card section half">
          {/* Keyed so the form shows the saved values after each save. */}
          <ShippingForm key={shippingKey(order)} order={order} />
        </section>
        <section className="card section">
          <OrderNotes order={order} />
        </section>
      </div>
    </>
  );
}

// What a club user sees: their order's status, shipping and items, read only, with no factory details.
export function ClubOrderPage({ order }: { order: Order }) {
  return (
    <>
      <OrdersBackLink order={order} />
      <div className="page-head">
        <div className="title-block">
          <h1>
            <span className="mono">{order.margen_order_id}</span> <OrderStatus order={order} club />
          </h1>
          <p className="muted">
            Added {formatDate(order.created_at)}
            {archivedNote(order)}
          </p>
        </div>
      </div>
      {/* One full-width card per row: the details read across, the items below. */}
      <div className="detail-grid stacked titles-outside">
        <section className="card section half">
          <h2>Order details</h2>
          <dl className="details across">
            {detail("Add-ons", <OrderAddons order={order} />)}
            {neededByAndRace(order, detail)}
            {shippingDetails(order)}
          </dl>
        </section>
        <section className="card section half">
          <OrderDelivery order={order} canEdit={false} />
        </section>
        <section className="card section">
          <OrderLines order={order} canEdit={false} />
        </section>
        <section className="card section half">
          <OrderFiles order={order} />
        </section>
        <section className="card section half">
          <OrderPrice order={order} canEdit={false} />
        </section>
      </div>
    </>
  );
}
