import { Navigate } from "react-router";
import { Link, useSearchParams } from "react-router";
import { useSignedIn } from "../../auth/AuthProvider";
import { WarningSign } from "../../components/Checks";
import { DatePicker } from "../../components/DatePicker";
import { ListPage, SortHeader, useRemoteList } from "../../components/ListPage";
import { Dash, Options, OrDash, OrderBadge, loadingState } from "../../components/ui";
import { type Order, useFactories, useMenuCount, useOrderList } from "../../data/queries";
import { type OrderList, PAGES } from "../../lib/constants";
import { formatDate, plural } from "../../lib/format";
import { orderStatusChoices, orderStatusLabels } from "../../lib/statusFlow";
import { useMyOrganizations } from "../organizations/ShipsTo";
import { useSetOrderField, useStatusChange } from "./OrderStatusActions";
import { OrderFactory, OrderOrganization, ShipDay } from "./orderParts";
import { isReady, listWarnings, readinessOf } from "./readiness";

// An order list: the database searches and sorts it, and sends 100 orders at a time.
export function OrdersList({ list, adding }: { list: OrderList | "archived-orders"; adding: boolean }) {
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
  const intro =
    list === "customs"
      ? role === "admin"
        ? "Orders not sent to a factory yet. A ✓ means the order is complete and ready to send."
        : "Orders MARGEN has received and is checking."
      : archived
        ? "Cancelled orders, and orders that have been archived."
        : undefined;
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
        intro={intro}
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
        newTo={adminView && isNew ? "/order" : undefined}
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
            {/* New orders have no factory order ID yet. */}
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
            <SortHeader column="status">Status</SortHeader>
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
                {adminView && (isNew && isReady(readinessOf(o)) ? <ReadyTick /> : <OrderWarning order={o} />)}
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
              {/* Factory users change these two right in the list. */}
              {factoryView ? (
                <FactoryRowCells order={o} />
              ) : (
                <>
                  <td>
                    <OrderBadge status={o.order_status} club={role === "club"} />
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

// The factory's Status and Est. shipping cells in the Orders list, each saved as soon as it changes.
function FactoryRowCells({ order }: { order: Order }) {
  const setField = useSetOrderField(order);
  const { change, dialog, busy } = useStatusChange(order, false);
  const id = order.margen_order_id;
  return (
    <>
      <td>
        <select
          className="cell-input"
          aria-label={`Status of ${id}`}
          value={order.order_status}
          disabled={busy || orderStatusChoices(order, false).length < 2}
          onChange={(e) => change(e.target.value)}
        >
          <Options labels={orderStatusLabels(order, false)} />
        </select>
        {dialog}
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

// The warning sign before an order in the admin's lists when it's missing something the order page warns about.
// Red when the order can't be sent to a factory without it. Hovering it lists what's missing.
function OrderWarning({ order }: { order: Order }) {
  return <WarningSign missing={listWarnings(order)} testId={`order-warning-${order.id}`} />;
}

const ReadyTick = () => (
  <span className="ready-tick" role="img" aria-label="Ready to send" title="Ready to send to a factory">
    ✓
  </span>
);

// The old address for adding an order: goes to the order form, for the same organization.
function AddOrder() {
  const [params] = useSearchParams();
  const forOrganization = params.get("organization");
  return <Navigate to={forOrganization ? `/order?organization=${forOrganization}` : "/order"} replace />;
}
