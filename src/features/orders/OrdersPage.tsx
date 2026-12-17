import { AddOrderOrganization } from "./AddOrderOrganization";
import { NewOrganizationForm } from "../organizations/OrganizationsPage";
import { useQueryClient } from "@tanstack/react-query";
import { useMyOrganizations } from "../organizations/ShipsTo";
import { SearchSelect, organizationOptions } from "../../components/SearchSelect";
import { useState, type ReactNode } from "react";
import { Link, Navigate, useNavigate, useSearchParams } from "react-router";
import { useSignedIn } from "../../auth/AuthProvider";
import { Dialog } from "../../components/Dialog";
import { ListPage, SortHeader, useRemoteList } from "../../components/ListPage";
import { useNotice } from "../../components/Notice";
import {
  BackLink,
  Dash,
  FormButtons,
  Missing,
  OrDash,
  OrderBadge,
  Optional,
  Options,
  ProductionBadge,
  QueryGate,
  StatusSelect,
  loadingState, Needed } from "../../components/ui";
import { NotChanged, expectRows, useDbAction, useDeleteRecord, useSaveRecord } from "../../data/mutations";
import { DatePicker, todayIso } from "../../components/DatePicker";
import { keys, useAddonNames, useFactories, useMenuCount, useOrder, useOrderLines, useOrderList, useOrganizations, useProjects, type Order } from "../../data/queries";
import { ORDER_STATUSES, PAGES, orderListOf, productionLabel, type OrderList } from "../../lib/constants";
import type { TablesUpdate } from "../../lib/database.types";
import { formatDate, formatDay, plural } from "../../lib/format";
import { deleteMessage, formValues, orNull } from "../../lib/forms";
import {
  PRODUCTION_STEPS,
  canArchive,
  canChangeFactory,
  canRemoveFactory,
  notStartedAllowed,
  orderStatusChoices,
  orderStatusLabels,
  productionChoices,
  productionLabels,
} from "../../lib/statusFlow";
import { isDuplicate, supabase, unwrap } from "../../lib/supabase";
import { OrderDelivery } from "./OrderDelivery";
import { isOpenProject } from "../projects/projects";
import { NeededByAndRaceFields, neededByAndRace, neededByAndRaceRow } from "./OrderRace";
import { NotesSection } from "../notes/NotesSection";
import { OrderFiles } from "./OrderFiles";
import { OrderHistory } from "./OrderHistory";
import { OrderLines } from "./OrderLines";
import { AddonPicker } from "../prices/AddonPicker";
import { addonsText } from "../prices/pricing";
import { OrderPrice } from "../prices/OrderPrice";
import { isReady, listWarnings, readinessOf } from "./readiness";
import { useConfirm } from "../../components/Confirm";
import { CheckList, WarningSign } from "../../components/Checks";
import { failing } from "../../lib/checks";
import { useMenuPage } from "../../components/menuPage";

// Admins open the organization's page; a club user, My organization.
function OrganizationLink({ organization }: { organization: { id: string; name: string } }) {
  const { role } = useSignedIn();
  return <Link to={role === "club" ? "/my-organization" : `/organizations/${organization.id}`}>{organization.name}</Link>;
}

// An order whose organization was deleted shows the name it kept, without a link.
const OrderOrganization = ({ order }: { order: Order }) =>
  order.organization ? (
    <OrganizationLink organization={order.organization} />
  ) : order.organization_name ? (
    <span title="This organization was deleted; the order keeps its name.">
      {order.organization_name} <span className="muted small">(deleted)</span>
    </span>
  ) : (
    <Dash />
  );

// The project the order is in, linked (admins only see the order page's details with it).
function OrderProject({ order }: { order: Order }) {
  const projects = useProjects();
  const project = order.project_id ? projects.data?.find((p) => p.id === order.project_id) : undefined;
  return project ? <Link to={`/projects/${project.id}`}>{project.name}</Link> : <Dash />;
}
const OrderFactory = ({ order }: { order: Order }) =>
  order.factory ? <Link to={`/factories/${order.factory.id}`}>{order.factory.name}</Link> : <Dash />;

const ShipDay = ({ day }: { day: string | null }) => (day ? <>{formatDay(day)}</> : <Dash />);

// A tracking link opens in a new tab; a tracking number is shown as it is.
const Tracker = ({ value }: { value: string | null }) =>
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
function ShippingFields({ order, shipped = false }: { order?: Order; shipped?: boolean }) {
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

const shippingRow = (v: Record<string, string>) => ({
  estimated_ship_date: orNull(v.estimated_ship_date),
  actual_ship_date: orNull(v.actual_ship_date),
  shipping_method: orNull(v.shipping_method),
  tracking_number: orNull(v.tracking_number),
});
const shippingKey = (o: Order) => [o.estimated_ship_date, o.actual_ship_date, o.shipping_method, o.tracking_number].join("|");

// The factory choices. "Not assigned" is left out once the factory can no longer be taken off the order.
function FactoryOptions({ allowNone = true }: { allowNone?: boolean }) {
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
function OrderAddons({ order }: { order: Order }) {
  const names = useAddonNames();
  if (!order.addon_ids?.length) return <>None</>;
  return <>{names.data ? addonsText(order.addon_ids, names.data) : "…"}</>;
}

// `forOrganization`: a new order started from an organization's page (Create an order), which has it chosen and goes
// back there on Cancel.
function OrderForm({ order, forOrganization }: { order?: Order; forOrganization?: string }) {
  const save = useSaveRecord("orders");
  const organizations = useOrganizations();
  const projects = useProjects();
  // Active projects, and the one the order is in now, whatever its status.
  const projectChoices = (projects.data ?? []).filter((p) => isOpenProject(p) || p.id === order?.project_id);
  const factories = useFactories();
  const addonNames = useAddonNames();
  const { notify } = useNotice();
  const queryClient = useQueryClient();
  const back = order ? `/customs/${order.id}` : forOrganization ? `/organizations/${forOrganization}` : "/customs";
  // Not in the list? Add organization opens over this window; the new one is then chosen here.
  const [addingOrganization, setAddingOrganization] = useState(false);
  const [chosenOrganization, setChosenOrganization] = useState(order?.organization_id ?? forOrganization ?? "");
  // Bumped when one is added here, so the box starts again showing it.
  const [organizationsAdded, setOrganizationsAdded] = useState(0);
  return (
    <>
      <form
        className="stack"
        onSubmit={(event) => {
          const v = formValues(event);
          const row = {
            margen_order_id: v.margen_order_id,
            organization_id: orNull(v.organization_id),
            // Each ticked add-on is charged on the pieces of its own style.
            addon_ids: new FormData(event.currentTarget).getAll("addon_ids").map(String),
            ...neededByAndRaceRow(v),
            project_id: orNull(v.project_id),
            // The factory order ID and the shipping details are added later in the workflow, not with a new order.
            // Before production they aren't in the form at all (see showsFactoryOrderId), so they're left as they are.
            ...(order && showsFactoryOrderId(order) && { factory_order_id: orNull(v.factory_order_id) }),
            ...(order && shippingDetails(order) && shippingRow(v)),
            // A new order starts Received, with production Not started and no factory: the database sets them.
            // The statuses change from the buttons at the top of the order page, not here.
            ...(order && { factory_id: canChangeFactory(order) ? orNull(v.factory_id) : order.factory_id }),
          };
          if (!row.margen_order_id) return notify("error", "The order needs a Margen order ID.");
          save.mutate({ row, id: order?.id, label: `order ${row.margen_order_id}` });
        }}
      >
        <label>
          <Needed>Margen order ID</Needed>
          <input name="margen_order_id" required autoFocus autoComplete="off" defaultValue={order?.margen_order_id} placeholder="e.g. 2026_1_OUTRIGGER" />
        </label>
        {order && showsFactoryOrderId(order) && (
          <label>
            <Optional>Factory order ID</Optional>
            <input name="factory_order_id" autoComplete="off" defaultValue={order.factory_order_id ?? ""} placeholder="e.g. RKU12060-M" />
          </label>
        )}
        {/* Optional: an order can be added before its club is known, but it can't be marked Ready for prod without one. */}
        <SearchSelect
          name="organization_id"
          label={<Optional>Organization</Optional>}
          options={organizationOptions(organizations.data)}
          defaultValue={chosenOrganization}
          emptyLabel="No organization"
          disabled={organizations.isPending}
          onChange={setChosenOrganization}
          key={`${organizations.data ? "ready" : "loading"}-${organizationsAdded}`}
        />
        <p className="small muted">
          Not in the list?{" "}
          <button type="button" className="link-button" onClick={() => setAddingOrganization(true)}>
            Add a new organization
          </button>
        </p>
        <fieldset className="addon-fieldset">
          <legend>Add-ons</legend>
          <AddonPicker
            key={addonNames.data ? "ready" : "loading"}
            addons={addonNames.data ?? []}
            defaultChosen={order?.addon_ids ?? []}
            emptyText={addonNames.isPending ? "Loading add-ons…" : "No style has add-ons yet: add them on Prices."}
          />
        </fieldset>
        <NeededByAndRaceFields order={order} />
        <label>
          <Optional>Project</Optional>
          <select key={projects.isPending ? "loading" : "ready"} name="project_id" defaultValue={order?.project_id ?? ""} disabled={projects.isPending}>
            <option value="">Not in a project</option>
            {projectChoices.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </label>
        {order ? (
          <>
            {/* A factory is picked once the order is Ready for prod, so a Received order doesn't offer it. */}
            {showsFactory(order) && (
              <label>
                <Optional>Factory</Optional>
                <select
                  name="factory_id"
                  key={factories.data ? "ready" : "loading"}
                  defaultValue={order.factory_id ?? ""}
                  disabled={!canChangeFactory(order)}
                  title={canChangeFactory(order) ? undefined : "A factory is assigned once the order is Ready for prod."}
                >
                  <FactoryOptions allowNone={!order.factory_id || canRemoveFactory(order)} />
                </select>
              </label>
            )}
            <p className="muted small">Change the order and production status from the buttons at the top of the page.</p>
          </>
        ) : (
          <p className="muted small">
            The order starts as Received, with production Not started. Mark it Ready for prod, then assign a factory to start production.
          </p>
        )}
        {order && shippingDetails(order) && <ShippingFields order={order} />}
        <FormButtons label={order ? "Save changes" : "Add order"} cancel={back} busy={save.isPending} />
      </form>
      {addingOrganization && (
        <Dialog title="Add organization" onClose={() => setAddingOrganization(false)}>
          <NewOrganizationForm
            submitLabel="Add organization"
            intro={<p className="muted small">It&apos;s chosen for this order once it&apos;s added. The rest of the order stays as you filled it in.</p>}
            onCancel={() => setAddingOrganization(false)}
            onAdded={async (organizationId) => {
              // Wait for the list to have it, so the order's Organization box can show it.
              await queryClient.refetchQueries({ queryKey: keys.organizations });
              setChosenOrganization(organizationId);
              setOrganizationsAdded((n) => n + 1);
              setAddingOrganization(false);
            }}
          />
        </Dialog>
      )}
    </>
  );
}

// The order pages, under the Orders menu, and each order's own page (#/customs/<id>); the data is the
// "orders" table. `list` picks which orders are listed: New (#/customs, the default), In production,
// Shipped, or Cancelled & archived: cancelled orders, and the shipped ones an admin has archived (older
// orders may have been archived at another status).
// Factory users see the same pages without club details, and change only production and shipping;
// club users see them read only, without factory details. The database only returns each one's own orders.
// Adding an order happens in a window over the list (#/customs/new); it opens the new one's page.
// Add order, over the New list. From an organization's page (#/customs/new?organization=<id>) it has that organization
// chosen, and closing it goes back there.
function AddOrder() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const forOrganization = params.get("organization") ?? undefined;
  return (
    <Dialog title="Add order" onClose={() => navigate(forOrganization ? `/organizations/${forOrganization}` : "/customs")}>
      <OrderForm forOrganization={forOrganization} />
    </Dialog>
  );
}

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
        if (!order.data) return <Missing back="/customs" backLabel="New" what="order" />;
        if (role === "admin") return <OrderPage order={order.data} editing={editing} />;
        return role === "factory" ? <FactoryOrderPage order={order.data} /> : <ClubOrderPage order={order.data} />;
      }}
    </QueryGate>
  );
}

// An order list: the database searches and sorts it, and sends 100 orders at a time.
function OrdersList({ list, adding }: { list: OrderList | "archived-orders"; adding: boolean }) {
  const archived = list === "archived-orders";
  const title = PAGES.find((p) => p.name === list)!.label;
  const remote = useRemoteList(title);
  const { role, userId } = useSignedIn();
  // Admins can show one factory's orders; the factory page's Orders by status opens the lists this way
  // (e.g. #/production-orders?factory=<id>). Factory users only ever see their own.
  const [params, setParams] = useSearchParams();
  const factoryId = role === "admin" ? (params.get("factory") ?? "") : "";
  const factories = useFactories();
  const orders = useOrderList(list, remote.search, remote.sort, factoryId);
  // The menu's count: every order on the list, whatever the search.
  const total = useMenuCount(list, role, userId);
  const adminView = role === "admin";
  // A club user with several organizations sees which one each order is for.
  const myOrganizations = useMyOrganizations(role === "club");
  const showsOrganization = adminView || (myOrganizations.data?.length ?? 0) > 1;
  const factoryView = role === "factory";

  // An order changed between two pages could come twice.
  const all = [...new Map((orders.data?.pages ?? []).flatMap((p) => p.orders).map((o) => [o.id, o])).values()];
  // The first page says how many orders match.
  const matching = orders.data?.pages[0]?.total ?? 0;
  const isNew = list === "customs";
  return (
    <>
      {adding && <AddOrder />}
      <ListPage
        title={title}
        count={factoryId ? matching : (total.data ?? matching)}
        filters={
          adminView && (
            <select
              className="filter"
              aria-label="Filter by factory"
              value={factoryId}
              onChange={(e) => setParams(e.target.value ? { factory: e.target.value } : {}, { replace: true })}
            >
              <option value="">All factories</option>
              {(factories.data ?? []).map((f) => (
                <option key={f.id} value={f.id}>
                  {f.name}
                </option>
              ))}
            </select>
          )
        }
        remote={{
          ...remote.list,
          more: orders.hasNextPage && (
            <div className="list-more">
              <span className="muted small">
                Showing {all.length} of {matching}
              </span>
              <button type="button" onClick={() => orders.fetchNextPage()} disabled={orders.isFetchingNextPage}>
                {orders.isFetchingNextPage ? "Loading…" : "Show more"}
              </button>
            </div>
          ),
        }}
        newTo={adminView && isNew ? "/customs/new" : undefined}
        newLabel="Add"
        placeholder="Search orders"
        loading={loadingState([orders])}
        empty="No orders here."
        selection={{
          noun: "order",
          summary: (ids) => plural(all.filter((o) => ids.includes(o.id)).reduce((sum, o) => sum + o.pieces, 0), "piece"),
        }}
        head={
          <>
            <SortHeader column="id">Margen order ID</SortHeader>
            {/* New lists only Received and Ready for prod orders, which have no factory order ID yet. */}
            {role !== "club" && !isNew && (
              <SortHeader column="factory_order" className={factoryView ? undefined : "hide-sm"}>
                Factory order ID
              </SortHeader>
            )}
            {showsOrganization && (
              <SortHeader column="organization" className="hide-sm">
                Organization
              </SortHeader>
            )}
            {adminView && (
              <SortHeader column="factory" className="hide-sm">
                Factory
              </SortHeader>
            )}
            <SortHeader column="status">Order status</SortHeader>
            <SortHeader column="production">Production</SortHeader>
            <SortHeader column="ship" className={adminView ? "hide-sm" : undefined}>
              Est. shipping
            </SortHeader>
            <SortHeader column="pieces" className="num hide-sm" firstDescending>
              Pieces
            </SortHeader>
            {archived && (
              <SortHeader column="archived" className="hide-sm" firstDescending>
                Archived
              </SortHeader>
            )}
          </>
        }
        rows={all.map((o) => ({
          key: o.id,
          to: `/customs/${o.id}`,
          cells: (
            <>
              <td>
                {adminView && <OrderWarning order={o} />}
                <Link to={`/customs/${o.id}`} className="strong mono">
                  {o.margen_order_id}
                </Link>
              </td>
              {/* Factory users set their own order ID right in the list. */}
              {isNew ? null : factoryView ? (
                <FactoryOrderIdCell order={o} />
              ) : (
                role !== "club" && (
                  <td className="mono hide-sm">
                    <OrDash>{o.factory_order_id}</OrDash>
                  </td>
                )
              )}
              {showsOrganization && (
                <td className="hide-sm">
                  <OrderOrganization order={o} />
                </td>
              )}
              {adminView && (
                <td className="hide-sm">
                  <OrderFactory order={o} />
                </td>
              )}
              <td>
                <OrderBadge status={o.order_status} />
              </td>
              {/* Factory users change these two right in the list. */}
              {factoryView ? (
                <FactoryRowCells order={o} />
              ) : (
                <>
                  <td>
                    <ProductionBadge status={o.production_status} />
                  </td>
                  <td className={adminView ? "hide-sm" : undefined}>
                    <ShipDay day={o.estimated_ship_date} />
                  </td>
                </>
              )}
              <td className="num hide-sm">{o.pieces || <Dash />}</td>
              {archived && <td className="hide-sm">{o.archived_at ? formatDate(o.archived_at) : <Dash />}</td>}
            </>
          ),
        }))}
      />
    </>
  );
}

// Fields changed in place: production and archiving from an order page's header, accepting from its readiness bar,
// or in the factory's Orders list.
// "archived" takes any value to archive the order now, or "" to bring it back.
type QuickField = "start_production" | "order_status" | "production_status" | "factory_id" | "factory_order_id" | "estimated_ship_date" | "archived";
const QUICK_CHANGES: Record<QuickField, (value: string) => TablesUpdate<"orders">> = {
  start_production: (factoryId) => ({ factory_id: factoryId, order_status: "in_production" }),
  factory_order_id: (value) => ({ factory_order_id: value.trim() || null }),
  order_status: (value) => ({ order_status: value }),
  production_status: (value) => ({ production_status: value || null }),
  factory_id: (value) => ({ factory_id: value || null }),
  estimated_ship_date: (value) => ({ estimated_ship_date: value || null }),
  archived: (value) => ({ archived_at: value ? new Date().toISOString() : null }),
};

// Back to the list the order is on, which the menu highlights too.
function OrdersBackLink({ order }: { order: Order }) {
  const list = orderListOf(order);
  useMenuPage(list);
  return <BackLink to={`/${list}`}>{PAGES.find((p) => p.name === list)?.label}</BackLink>;
}

const archivedNote = (order: Order) => (order.archived_at ? ` · Archived ${formatDate(order.archived_at)}` : "");

function useSetOrderField(order: Order) {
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
      if (field === "start_production") return `Order ${id} is now In production at ${factoryName(value)}.`;
      if (field === "production_status") return `Order ${id} production: ${productionLabel(value || null)}.`;
      if (field === "archived") return value ? `Archived order ${id}.` : `Order ${id} is no longer archived.`;
      if (field === "estimated_ship_date")
        return value ? `Order ${id} is estimated to ship on ${formatDay(value)}.` : `Removed the estimated shipping date of order ${id}.`;
      return value ? `Order ${id} is assigned to ${factoryName(value)}.` : `Order ${id} is no longer assigned to a factory.`;
    },
    failure: () => `Couldn't change ${label}`,
  });
}

// What an order's next step is, as one main button at the top of its page: Mark ready for prod, Start production, then each
// production step up to Mark shipped. Nothing for a shipped, cancelled or archived order. Factories only get the
// production steps.
export function nextOrderStep(order: Order, admin: boolean): { label: string; go: "accept" | "start" | string } | null {
  if (order.archived_at) return null;
  if (admin && order.order_status === "received") return { label: "Mark ready for prod", go: "accept" };
  if (admin && order.order_status === "accepted") return { label: "Start production", go: "start" };
  if (order.order_status !== "in_production") return null;
  const next = PRODUCTION_STEPS[PRODUCTION_STEPS.indexOf(order.production_status) + 1];
  if (next === undefined || next === null) return null;
  return { label: next === "shipped" ? "Mark shipped" : `Move to ${productionLabel(next)}`, go: next };
}

// The status controls at the top of an order page, the same as on every record: the next-step button, then a Status
// menu for any other move (admins only) and a Production status menu while production can change.
function OrderStatusActions({ order, admin }: { order: Order; admin: boolean }) {
  const setField = useSetOrderField(order);
  const ask = useConfirm();
  const { notify } = useNotice();
  const [starting, setStarting] = useState(false);
  const [shipping, setShipping] = useState(false);
  const id = order.margen_order_id;
  const step = nextOrderStep(order, admin);

  // An order that isn't ready doesn't go to Ready for prod: say what's missing, and show the "Ready for prod?" checklist.
  const accept = () => {
    const missing = failing(readinessOf(order)).filter((c) => c.needed);
    if (!missing.length) return setField.mutate({ field: "order_status", value: "accepted" });
    notify("error", `Order ${id} can't be marked Ready for prod yet. Missing: ${missing.map((c) => c.label.toLowerCase()).join(", ")}.`);
    document.querySelector("[aria-label='Ready for prod?']")?.scrollIntoView({ behavior: "smooth", block: "center" });
  };
  // Starting production needs a factory: straight away if one is assigned, else pick it first.
  const start = () => (order.factory_id ? setField.mutate({ field: "start_production", value: order.factory_id }) : setStarting(true));
  const go = (to: string) => {
    if (to === "accept" || to === "accepted") return accept();
    if (to === "start" || to === "in_production") return start();
    // Shipping asks for the shipping details first.
    if (to === "shipped" && order.production_status !== "shipped") return setShipping(true);
    return setField.mutate({ field: "production_status", value: to });
  };
  const changeStatus = async (to: string) => {
    if (to === "cancelled" && !(await ask(`Cancel order ${id}?\n\nIt moves to Cancelled & archived, and its status can't change after that.`))) return;
    if (to === "accepted" || to === "in_production") return go(to);
    setField.mutate({ field: "order_status", value: to });
  };
  const productionCanChange = !order.archived_at && (order.order_status === "in_production" || order.order_status === "shipped");

  return (
    <>
      {step && (
        <button type="button" className="primary step-button" disabled={setField.isPending} onClick={() => go(step.go)}>
          {step.label}
        </button>
      )}
      {admin && (
        <StatusSelect
          name="Order status"
          value={order.order_status}
          labels={orderStatusLabels(order)}
          disabled={setField.isPending || orderStatusChoices(order).length < 2}
          onChange={changeStatus}
        />
      )}
      {productionCanChange && (
        <StatusSelect
          label="Production status"
          name="Production status"
          value={order.production_status ?? ""}
          labels={productionLabels(order)}
          emptyLabel={notStartedAllowed(order) ? "Not started" : undefined}
          disabled={setField.isPending || productionChoices(order).length < 2}
          onChange={go}
        />
      )}
      {starting && <StartProduction order={order} onClose={() => setStarting(false)} setField={setField} />}
      {shipping && <ShipOrder order={order} onClose={() => setShipping(false)} />}
    </>
  );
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
              production_status: "shipped",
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

// Picks the factory a Ready for prod order goes to, and starts its production.
function StartProduction({ order, onClose, setField }: { order: Order; onClose: () => void; setField: ReturnType<typeof useSetOrderField> }) {
  const factories = useFactories();
  return (
    <Dialog title="Start production" onClose={onClose}>
      <form
        className="stack"
        onSubmit={(event) => {
          const v = formValues(event);
          setField.mutate({ field: "start_production", value: v.factory_id }, { onSuccess: onClose });
        }}
      >
        <p className="muted small">Order {order.margen_order_id} goes In production at this factory, which sees it from now on.</p>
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
        <FormButtons label="Start production" cancel={onClose} busy={setField.isPending} />
      </form>
    </Dialog>
  );
}

// The factory's Production and Est. shipping cells in the Orders list, each saved as soon as it changes.
function FactoryRowCells({ order }: { order: Order }) {
  const setField = useSetOrderField(order);
  const [shipping, setShipping] = useState(false);
  const id = order.margen_order_id;
  return (
    <>
      <td>
        <select
          className="cell-input"
          aria-label={`Production status of ${id}`}
          value={order.production_status ?? ""}
          disabled={setField.isPending}
          onChange={(e) =>
            e.target.value === "shipped" && order.production_status !== "shipped"
              ? setShipping(true)
              : setField.mutate({ field: "production_status", value: e.target.value })
          }
        >
          <Options labels={productionLabels(order)} emptyLabel={notStartedAllowed(order) ? "Not started" : undefined} />
        </select>
        {shipping && <ShipOrder order={order} onClose={() => setShipping(false)} />}
      </td>
      <td>
        <DatePicker
          label={`Estimated shipping date of ${id}`}
          value={order.estimated_ship_date}
          disabled={setField.isPending}
          // A date that has passed shows in red until the order ships.
          markPast={order.order_status !== "shipped"}
          onChange={(day) => setField.mutate({ field: "estimated_ship_date", value: day ?? "" })}
        />
      </td>
    </>
  );
}

// The factory's Factory order ID cell in the Orders list: typed in place, saved when leaving the box or on Enter.
// Escape puts back the saved one.
function FactoryOrderIdCell({ order }: { order: Order }) {
  const setField = useSetOrderField(order);
  const saved = order.factory_order_id ?? "";
  const save = (input: HTMLInputElement) => {
    const value = input.value.trim();
    input.value = value;
    if (value !== saved) setField.mutate({ field: "factory_order_id", value });
  };
  return (
    <td>
      <input
        className="cell-input mono"
        aria-label={`Factory order ID of ${order.margen_order_id}`}
        placeholder="Add ID"
        autoComplete="off"
        // Remounts with the saved ID after each change, or when a change fails.
        key={`${saved}-${setField.failureCount}`}
        defaultValue={saved}
        disabled={setField.isPending}
        onBlur={(e) => save(e.currentTarget)}
        onKeyDown={(e) => {
          if (e.key === "Enter") e.currentTarget.blur();
          if (e.key === "Escape") {
            e.currentTarget.value = saved;
            e.currentTarget.blur();
          }
        }}
      />
    </td>
  );
}

// Both statuses, next to the order's name at the top of its page: the order status, then production's.
const OrderStatuses = ({ order }: { order: Order }) => (
  <span className="title-statuses">
    <OrderBadge status={order.order_status} />
    <span title="Production status">
      {/* Not started has no colour of its own: an outlined, see-through badge the same size as the others. */}
      {order.production_status ? <ProductionBadge status={order.production_status} /> : <span className="status status-outline">Not started</span>}
    </span>
  </span>
);

const detail = (term: string, value: ReactNode, className?: string) => (
  <div>
    <dt>{term}</dt>
    <dd className={className}>{value}</dd>
  </div>
);

// Received or Ready for prod: no factory has the order yet, so its factory order ID and shipping details are still empty.
const beforeProduction = (order: Pick<Order, "order_status">) => order.order_status === "received" || order.order_status === "accepted";
// Whether to show the factory order ID: from production on, or before if one was filled in anyway.
const showsFactoryOrderId = (order: Pick<Order, "order_status" | "factory_order_id">) => !beforeProduction(order) || Boolean(order.factory_order_id);
// Whether to show the factory: from Ready for prod on, when one can be picked, or before if one is set anyway.
const showsFactory = (order: Pick<Order, "order_status" | "factory_id">) => order.order_status !== "received" || Boolean(order.factory_id);

// The shipping details, once the order can have any: the factory fills them in after production starts, so a Received
// or Ready for prod order leaves them out, unless one was filled in anyway.
function shippingDetails(order: Order) {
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

// The warning sign before an order in the admin's lists when it's missing something the order page warns about.
// Red when the order can't be marked Ready for prod without it. Hovering it lists what's missing.
function OrderWarning({ order }: { order: Order }) {
  return <WarningSign missing={listWarnings(order)} testId={`order-warning-${order.id}`} />;
}

// For a Received order: whether it seems to have everything it needs to be Ready for prod, and what's missing.
export function ReadinessBar({ order }: { order: Order }) {
  const checks = readinessOf(order);
  const ready = isReady(checks);
  const needed = checks.filter((c) => !c.ok && c.needed);
  const worth = checks.filter((c) => !c.ok && !c.needed);
  return (
    <section className={`card readiness ${ready ? "ready" : "not-ready"}`} aria-label="Ready for prod?">
      <div className="readiness-head">
        <span className="readiness-icon" aria-hidden="true">
          {ready ? "✓" : "!"}
        </span>
        <div className="readiness-title">
          <strong>{ready ? "Can be marked Ready for prod" : "Not ready for prod yet"}</strong>
          <span className="muted small">
            {ready
              ? worth.length
                ? "Everything needed is there; a few details are still worth adding."
                : "The order has everything it needs."
              : `Missing ${plural(needed.length, "thing")} before it can be marked Ready for prod.`}
          </span>
        </div>
      </div>
      <CheckList checks={checks} />
    </section>
  );
}

function OrderPage({ order, editing }: { order: Order; editing: boolean }) {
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
            <span className="mono">{order.margen_order_id}</span> <OrderStatuses order={order} />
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
            {/* Archiving keeps the order's status; it only moves the order to Cancelled & archived. Only Shipped orders. */}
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
      {order.order_status === "received" && !order.archived_at && <ReadinessBar order={order} />}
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
                {detail("Add-ons", <OrderAddons order={order} />)}
                {detail("Project", <OrderProject order={order} />)}
                {neededByAndRace(order, detail, true)}
                {shippingDetails(order)}
                {detail("Added", formatDate(order.created_at))}
              </dl>
          </>
        </section>
        <section className="card section half">
          <OrderDelivery order={order} canEdit={order.production_status !== "shipped"} />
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

// Internal notes on an order, shared between the admins and the order's factory. Clubs never see them.
function OrderNotes({ order }: { order: Order }) {
  return (
    <NotesSection
      subject={{ order_id: order.id }}
      placeholder="Add a note about this order…"
      hint="Shared between MARGEN and the factory, never the club. A note emails the other side."
    />
  );
}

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
        {order.production_status !== "shipped" && (
          <p className="muted small">
            Marking the order Shipped asks for the actual shipping date, the shipping method and the tracker. You can fill
            them in here ahead of time.
          </p>
        )}
        <ShippingFields order={order} shipped={order.production_status === "shipped"} />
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
// the production status and the shipping details, and nothing else; the database enforces that too.
function FactoryOrderPage({ order }: { order: Order }) {
  return (
    <>
      <OrdersBackLink order={order} />
      <div className="page-head">
        <div className="title-block">
          <h1>
            <span className="mono">{order.margen_order_id}</span> <OrderStatuses order={order} />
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
function ClubOrderPage({ order }: { order: Order }) {
  return (
    <>
      <OrdersBackLink order={order} />
      <div className="page-head">
        <div className="title-block">
          <h1>
            <span className="mono">{order.margen_order_id}</span> <OrderStatuses order={order} />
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
