import { expectRows, useDbAction } from "../../data/mutations";
import type { Order } from "../../data/queries";
import type { TablesUpdate } from "../../lib/database.types";
import { formatDate } from "../../lib/format";
import { formValues } from "../../lib/forms";
import { supabase, unwrap } from "../../lib/supabase";
import { OrderPrice } from "../prices/OrderPrice";
import { OrderFiles } from "./OrderFiles";
import { OrderLines } from "./OrderLines";
import { OrderFacts, OrderProgress } from "./OrderProgress";
import { OrderStatusActions } from "./OrderStatusActions";
import { OrderNotes, OrdersBackLink, ShippingFields, archivedNote, shippingKey, shippingRow } from "./orderParts";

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
          <p className="muted small">When you mark the order Shipped, you give the shipping date, the shipping method and the tracker.</p>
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
    <div className="record-page">
      <OrdersBackLink order={order} />
      <div className="page-head">
        <div className="title-block">
          <h1>{order.margen_order_id}</h1>
          <p className="muted">
            {order.factory_order_id ? `Your order ID: ${order.factory_order_id}` : "No factory order ID yet"}
            {archivedNote(order)}
          </p>
        </div>
        <OrderStatusActions order={order} admin={false} />
      </div>
      <OrderProgress order={order}>
        <OrderFacts order={order} factoryId />
      </OrderProgress>
      <div className="record-row items-amount">
        <section className="card section">
          <OrderLines order={order} canEdit={false} />
        </section>
        <section className="card section">
          {/* Keyed so the form shows the saved values after each save. */}
          <ShippingForm key={shippingKey(order)} order={order} />
        </section>
      </div>
      <OrderFiles order={order} />
      <section className="card section">
        <OrderNotes order={order} />
      </section>
    </div>
  );
}

// What a club user sees: their order's status, shipping and items, read only, with no factory details.
export function ClubOrderPage({ order }: { order: Order }) {
  return (
    <div className="record-page">
      <OrdersBackLink order={order} />
      <div className="page-head">
        <div className="title-block">
          <h1>{order.margen_order_id}</h1>
          <p className="muted">
            Added {formatDate(order.created_at)}
            {archivedNote(order)}
          </p>
        </div>
      </div>
      <OrderProgress order={order}>
        <OrderFacts order={order} />
      </OrderProgress>
      <div className="record-row items-amount">
        <section className="card section">
          <OrderLines order={order} canEdit={false} />
        </section>
        <section className="card section">
          <OrderPrice order={order} canEdit={false} />
        </section>
      </div>
      <OrderFiles order={order} />
    </div>
  );
}
