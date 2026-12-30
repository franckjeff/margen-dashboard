import { Link, useNavigate } from "react-router";
import { CheckList } from "../../components/Checks";
import { useConfirm } from "../../components/Confirm";
import { Dialog } from "../../components/Dialog";
import { OrDash } from "../../components/ui";
import { useDeleteRecord } from "../../data/mutations";
import { type Order, useOrderLines } from "../../data/queries";
import { formatDate, plural } from "../../lib/format";
import { deleteMessage } from "../../lib/forms";
import { canArchive } from "../../lib/statusFlow";
import { OrderPrice } from "../prices/OrderPrice";
import { AddOrderOrganization } from "./AddOrderOrganization";
import { ApprovalLines } from "./OrderApprovals";
import { OrderDelivery } from "./OrderDelivery";
import { OrderFiles } from "./OrderFiles";
import { OrderForm } from "./OrderForm";
import { OrderHistory } from "./OrderHistory";
import { OrderLines } from "./OrderLines";
import { neededByAndRace } from "./OrderRace";
import { OrderTasks } from "./OrderTasks";
import { OrderStatusActions, useSetOrderField } from "./OrderStatusActions";
import { OrderAddons, OrderFactory, OrderNotes, OrderOrganization, OrderStatus, OrdersBackLink, archivedNote, detail, shippingDetails, showsFactory, showsFactoryOrderId } from "./orderParts";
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
      {/* One full-width card per row: the details read across, the items and history below. */}
      <div className="detail-grid stacked titles-outside">
        <section className="card section half">
          <>
              {/* Edit sits on the section it changes, like Order delivery's, and opens a window over the page. */}
              <div className="section-head">
                <h2>Order details</h2>
                <Link to={`/customs/${order.id}/edit`} className="button small">
                  Edit
                </Link>
              </div>
              <dl className="details across">
                {detail("Margen order ID", order.margen_order_id, "mono")}
                {showsFactoryOrderId(order) && detail("Factory order ID", <OrDash>{order.factory_order_id}</OrDash>, "mono")}
                {detail(
                  "Organization",
                  // No organization yet: admins add one from here, without opening Edit.
                  !order.organization_id && !order.organization_name && !order.archived_at ? (
                    <AddOrderOrganization order={order} />
                  ) : (
                    <OrderOrganization order={order} />
                  ),
                )}
                {showsFactory(order) && detail("Factory", <OrderFactory order={order} />)}
                {showsFactory(order) && <ApprovalLines order={order} />}
                {detail("Add-ons", <OrderAddons order={order} />)}
                {neededByAndRace(order, detail, true)}
                {shippingDetails(order)}
                {detail("Added", formatDate(order.created_at))}
              </dl>
          </>
        </section>
        <section className="card section half">
          <OrderDelivery order={order} canEdit={order.order_status !== "shipped"} />
        </section>
        <section className="card section">
          <OrderLines order={order} canEdit />
        </section>
        <section className="card section half">
          <OrderFiles order={order} />
        </section>
        <section className="card section half">
          <OrderPrice order={order} canEdit />
        </section>
        <section className="card section">
          <OrderTasks orderId={order.id} />
        </section>
        <section className="card section">
          <OrderNotes order={order} />
        </section>
        <section className="card section">
          <OrderHistory orderId={order.id} />
        </section>
      </div>
      {editing && (
        <Dialog title="Edit order details" onClose={() => navigate(`/customs/${order.id}`)}>
          <OrderForm order={order} />
        </Dialog>
      )}
    </>
  );
}
