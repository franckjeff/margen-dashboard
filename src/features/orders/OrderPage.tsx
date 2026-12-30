import { Link, useNavigate } from "react-router";
import { CheckList } from "../../components/Checks";
import { useConfirm } from "../../components/Confirm";
import { Dialog } from "../../components/Dialog";
import { useDeleteRecord } from "../../data/mutations";
import { type Order, useOrderLines } from "../../data/queries";
import { plural } from "../../lib/format";
import { deleteMessage } from "../../lib/forms";
import { canArchive } from "../../lib/statusFlow";
import { OrderPrice } from "../prices/OrderPrice";
import { AddOrderOrganization } from "./AddOrderOrganization";
import { OrderFiles } from "./OrderFiles";
import { OrderForm } from "./OrderForm";
import { OrderHistory } from "./OrderHistory";
import { OrderLines } from "./OrderLines";
import { OrderFacts, OrderProgress } from "./OrderProgress";
import { OrderTasks } from "./OrderTasks";
import { OrderStatusActions, useSetOrderField } from "./OrderStatusActions";
import { OrderFactory, OrderNotes, OrderOrganization, OrdersBackLink, archivedNote } from "./orderParts";
import { isReady, readinessOf } from "./readiness";

// For a New order: whether it has everything a factory needs, and what's missing.
export function ReadinessBar({ order }: { order: Order }) {
  const checks = readinessOf(order);
  const ready = isReady(checks);
  const needed = checks.filter((c) => !c.ok && c.needed);
  const worth = checks.filter((c) => !c.ok && !c.needed);
  return (
    <section className={`card readiness ${ready ? "ready" : "not-ready"}`} aria-label="Ready to send?">
      <div className="readiness-head">
        <span className="readiness-icon" aria-hidden="true">
          {ready ? "✓" : "!"}
        </span>
        <div className="readiness-title">
          <strong>{ready ? "Ready to send to a factory" : "Not complete yet"}</strong>
          <span className="muted small">
            {ready
              ? worth.length
                ? "Everything needed is there; a few details are still worth adding."
                : "The order has everything it needs."
              : `Missing ${plural(needed.length, "thing")} before it can be sent to a factory.`}
          </span>
        </div>
      </div>
      <CheckList checks={checks} />
    </section>
  );
}

export function OrderPage({ order, editing }: { order: Order; editing: boolean }) {
  const ask = useConfirm();
  const remove = useDeleteRecord("orders");
  const orderLines = useOrderLines(order.id);
  const setField = useSetOrderField(order);
  const label = `order ${order.margen_order_id}`;
  const navigate = useNavigate();

  const confirmDelete = async () => {
    const lineCount = orderLines.data?.length ?? 0;
    const message = deleteMessage(label, [lineCount > 0 && `Its ${plural(lineCount, "item line")} will be deleted too.`]);
    if (await ask(message)) remove.mutate({ id: order.id, label });
  };

  return (
    <div className="record-page">
      <OrdersBackLink order={order} />
      <div className="page-head">
        <div className="title-block">
          <h1>{order.margen_order_id}</h1>
          <p className="muted">
            {/* No organization yet: admins add one from here, without opening Edit. */}
            {!order.organization_id && !order.organization_name ? (
              order.archived_at ? "No organization" : <AddOrderOrganization order={order} />
            ) : (
              <>
                For <OrderOrganization order={order} />
              </>
            )}
            {order.factory && (
              <>
                , made by <OrderFactory order={order} />
              </>
            )}
            {archivedNote(order)}
          </p>
        </div>
        <>
            <OrderStatusActions order={order} admin />
            {/* Archiving keeps the order's status; it only moves the order to Archived. Only Shipped orders. */}
            {(order.archived_at || canArchive(order)) && (
              <button
                type="button"
                disabled={setField.isPending}
                onClick={() => setField.mutate({ field: "archived", value: order.archived_at ? "" : "yes" })}
              >
                {order.archived_at ? "Unarchive" : "Archive"}
              </button>
            )}
            <button type="button" className="danger" onClick={confirmDelete} disabled={remove.isPending}>
              Delete
            </button>
        </>
      </div>
      {order.order_status === "new" && !order.archived_at && <ReadinessBar order={order} />}
      <OrderProgress order={order}>
        <OrderFacts
          order={order}
          linkEvent
          factoryId
          canEditDelivery={order.order_status !== "shipped"}
          action={
            <Link to={`/customs/${order.id}/edit`} aria-label="Edit details">
              Edit
            </Link>
          }
        />
      </OrderProgress>
      <div className="record-row items-amount">
        <section className="card section">
          <OrderLines order={order} canEdit />
        </section>
        <section className="card section">
          <OrderPrice order={order} canEdit />
        </section>
      </div>
      <OrderFiles order={order} />
      <div className="record-row">
        <div className="record-column">
          <section className="card section">
            <OrderNotes order={order} />
          </section>
          <section className="card section">
            <OrderTasks orderId={order.id} />
          </section>
        </div>
        <section className="card section">
          <OrderHistory orderId={order.id} />
        </section>
      </div>
      {editing && (
        <Dialog title="Edit order details" onClose={() => navigate(`/customs/${order.id}`)}>
          <OrderForm order={order} />
        </Dialog>
      )}
    </div>
  );
}
