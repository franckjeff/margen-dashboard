import { Link } from "react-router";
import { useSignedIn } from "../../auth/AuthProvider";
import { loadingState } from "../../components/ui";
import { useCurrentOrders, useMyOrderCounts } from "../../data/queries";
import { formatDate } from "../../lib/format";
import { CurrentOrders } from "../orders/CurrentOrders";
import { StatusCounts } from "./StatusCounts";
import { DashSection } from "./Section";

// A club's current orders, each with how far it is, in the three steps clubs see.
export function ClubOrders() {
  const orders = useCurrentOrders();
  return (
    <DashSection title="Your orders" side={<Link to="/shipped-orders">Shipped orders</Link>}>
      <div className="dash-pad">
        {loadingState([orders]) ??
          (orders.data!.length ? (
            <CurrentOrders orders={orders.data!} reader="club" about={(o) => `Added ${formatDate(o.created_at)}`} />
          ) : (
            <p className="muted">No orders being made right now. Click Submit an order to start one.</p>
          ))}
      </div>
    </DashSection>
  );
}

// How many of a factory's orders are at each step, as the database counts them: only theirs.
export function FactoryOrders() {
  const { role } = useSignedIn();
  const counts = useMyOrderCounts();
  return (
    <DashSection title="Your orders">
      <div className="dash-pad">{loadingState([counts]) ?? (role === "factory" && <StatusCounts counts={counts.data!} />)}</div>
    </DashSection>
  );
}
