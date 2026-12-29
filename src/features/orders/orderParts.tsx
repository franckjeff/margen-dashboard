import type { ReactNode } from "react";
import { Link } from "react-router";
import { useSignedIn } from "../../auth/AuthProvider";
import { useMenuPage } from "../../components/menuPage";
import { BackLink, Dash, Optional, OrDash, OrderBadge } from "../../components/ui";
import { type Order, useAddonNames, useFactories } from "../../data/queries";
import { PAGES, orderListOf } from "../../lib/constants";
import { formatDate, formatDay } from "../../lib/format";
import { orNull } from "../../lib/forms";
import { NotesSection } from "../notes/NotesSection";
import { addonsText } from "../prices/pricing";

// Pieces the order lists, pages and forms share: how an order's organization, factory, dates and status show.

// Admins open the organization's page; a club user, My organization.
function OrganizationLink({ organization }: { organization: { id: string; name: string } }) {
  const { role } = useSignedIn();
  return <Link to={role === "club" ? "/my-organization" : `/organizations/${organization.id}`}>{organization.name}</Link>;
}

// An order whose organization was deleted shows the name it kept, without a link.
export const OrderOrganization = ({ order }: { order: Order }) =>
  order.organization ? (
    <OrganizationLink organization={order.organization} />
  ) : order.organization_name ? (
    <span title="This organization was deleted; the order keeps its name.">
      {order.organization_name} <span className="muted small">(deleted)</span>
    </span>
  ) : (
    <Dash />
  );

export const OrderFactory = ({ order }: { order: Order }) =>
  order.factory ? <Link to={`/factories/${order.factory.id}`}>{order.factory.name}</Link> : <Dash />;

export const ShipDay = ({ day }: { day: string | null }) => (day ? <>{formatDay(day)}</> : <Dash />);

// A tracking link opens in a new tab; a tracking number is shown as it is.
export const Tracker = ({ value }: { value: string | null }) =>
  !value ? (
    <Dash />
  ) : /^https?:\/\//i.test(value) ? (
    <a href={value} target="_blank" rel="noreferrer">
      {value}
    </a>
  ) : (
    <>{value}</>
  );

// The shipping inputs, shared by the admin's order form and the factory's shipping form. `shipped` makes the actual
// shipping date, the method and the tracker required: a factory can't remove them once the order has shipped.
export function ShippingFields({ order, shipped = false }: { order?: Order; shipped?: boolean }) {
  const name = (label: string) => (shipped ? label : <Optional>{label}</Optional>);
  return (
    <div className="shipping-fields">
      <label>
        <Optional>Estimated shipping date</Optional>
        <input type="date" name="estimated_ship_date" defaultValue={order?.estimated_ship_date ?? ""} />
      </label>
      <label>
        {name("Actual shipping date")}
        <input type="date" name="actual_ship_date" required={shipped} defaultValue={order?.actual_ship_date ?? ""} />
      </label>
      <label>
        {name("Shipping method")}
        <input name="shipping_method" required={shipped} autoComplete="off" defaultValue={order?.shipping_method ?? ""} placeholder="e.g. DHL Express, sea freight" />
      </label>
      <label>
        {name("Tracker")}
        <input name="tracking_number" required={shipped} autoComplete="off" defaultValue={order?.tracking_number ?? ""} placeholder="Tracking number or link" />
      </label>
    </div>
  );
}

export const shippingRow = (v: Record<string, string>) => ({
  estimated_ship_date: orNull(v.estimated_ship_date),
  actual_ship_date: orNull(v.actual_ship_date),
  shipping_method: orNull(v.shipping_method),
  tracking_number: orNull(v.tracking_number),
});

export const shippingKey = (o: Order) => [o.estimated_ship_date, o.actual_ship_date, o.shipping_method, o.tracking_number].join("|");

// The factory choices. "Not assigned" is left out once the factory can no longer be taken off the order.
export function FactoryOptions({ allowNone = true }: { allowNone?: boolean }) {
  const factories = useFactories();
  return (
    <>
      {allowNone && <option value="">Not assigned</option>}
      {factories.data?.map((f) => (
        <option key={f.id} value={f.id}>
          {f.name}
        </option>
      ))}
    </>
  );
}

// The add-ons ticked for an order, named with their style: everyone who sees the order sees them, factories too.
export function OrderAddons({ order }: { order: Order }) {
  const names = useAddonNames();
  if (!order.addon_ids?.length) return <>None</>;
  return <>{names.data ? addonsText(order.addon_ids, names.data) : "…"}</>;
}

// Back to the list the order is on, which the menu highlights too.
export function OrdersBackLink({ order }: { order: Order }) {
  const list = orderListOf(order);
  useMenuPage(list);
  return <BackLink to={`/${list}`}>{PAGES.find((p) => p.name === list)?.label}</BackLink>;
}

export const archivedNote = (order: Order) => (order.archived_at ? ` · Archived ${formatDate(order.archived_at)}` : "");

// The status, next to the order's name at the top of its page.
export const OrderStatus = ({ order, club }: { order: Order; club?: boolean }) => (
  <span className="title-statuses">
    <OrderBadge status={order.order_status} club={club} />
  </span>
);

export const detail = (term: string, value: ReactNode, className?: string) => (
  <div>
    <dt>{term}</dt>
    <dd className={className}>{value}</dd>
  </div>
);

// New: no factory has the order yet, so its factory order ID and shipping details are still empty.
const beforeProduction = (order: Pick<Order, "order_status">) => order.order_status === "new";

// Whether to show the factory order ID: once a factory has the order, or before if one was filled in anyway.
export const showsFactoryOrderId = (order: Pick<Order, "order_status" | "factory_order_id">) => !beforeProduction(order) || Boolean(order.factory_order_id);

export const showsFactory = (order: Pick<Order, "order_status" | "factory_id">) => !beforeProduction(order) || Boolean(order.factory_id);

// The shipping details, once the order can have any: the factory fills them in, so a New order leaves
// them out, unless one was filled in anyway.
export function shippingDetails(order: Order) {
  const anyFilled = order.estimated_ship_date || order.actual_ship_date || order.shipping_method || order.tracking_number;
  if (beforeProduction(order) && !anyFilled) return null;
  return (
    <>
      {detail("Estimated shipping date", <ShipDay day={order.estimated_ship_date} />)}
      {detail("Actual shipping date", <ShipDay day={order.actual_ship_date} />)}
      {detail("Shipping method", <OrDash>{order.shipping_method}</OrDash>)}
      {detail("Tracker", <Tracker value={order.tracking_number} />, "mono")}
    </>
  );
}

// Internal notes on an order, shared between the admins and the order's factory. Clubs never see them.
export function OrderNotes({ order }: { order: Order }) {
  return (
    <NotesSection
      subject={{ order_id: order.id }}
      placeholder="Add a note about this order…"
      hint="Shared between MARGEN and the factory, never the club. A note emails the other side."
    />
  );
}
