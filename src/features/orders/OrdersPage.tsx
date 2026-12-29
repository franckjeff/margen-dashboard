import { Navigate } from "react-router";
import { useSignedIn } from "../../auth/AuthProvider";
import { Missing, QueryGate } from "../../components/ui";
import { useOrder } from "../../data/queries";
import type { OrderList } from "../../lib/constants";
import { OrderPage } from "./OrderPage";
import { OrdersList } from "./OrdersList";
import { ClubOrderPage, FactoryOrderPage } from "./OtherOrderPages";

// The order pages, under the Orders menu, and each order's own page (#/customs/<id>); the data is the
// "orders" table. `list` picks which orders are listed: New (#/customs, the default), In production,
// Shipped, or Archived: cancelled orders, and the shipped ones an admin has archived (older
// orders may have been archived at another status).
// Factory users see the same pages without club details, and change only its status and shipping;
// club users see them read only, without factory details. The database only returns each one's own orders.
// Orders are created on the order form (#/order). The old address for adding one (#/customs/new, with
// ?organization=<id> from an organization's page) still works: it goes there.
export function OrdersPage({ id, editing = false, list = "customs" }: { id?: string; editing?: boolean; list?: OrderList | "archived-orders" }) {
  const { role } = useSignedIn();
  if (role !== "admin" && (id === "import" || id === "new" || editing)) return <Navigate to={id === "import" || id === "new" ? "/customs" : `/customs/${id}`} replace />;
  if (id && id !== "new") return <OrderRecord id={id} editing={editing} />;
  return <OrdersList list={list} adding={id === "new"} />;
}

// An order's own page, which loads only that order and, in its sections, only its own lines, history and notes.
function OrderRecord({ id, editing }: { id: string; editing: boolean }) {
  const order = useOrder(id);
  const { role } = useSignedIn();
  return (
    <QueryGate queries={[order]}>
      {() => {
        if (!order.data) return <Missing back={role === "factory" ? "/production-orders" : "/customs"} backLabel={role === "factory" ? "In production" : "New orders"} what="order" />;
        if (role === "admin") return <OrderPage order={order.data} editing={editing} />;
        return role === "factory" ? <FactoryOrderPage order={order.data} /> : <ClubOrderPage order={order.data} />;
      }}
    </QueryGate>
  );
}
