import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Dialog } from "../../components/Dialog";
import { useNotice } from "../../components/Notice";
import { SearchSelect, organizationOptions } from "../../components/SearchSelect";
import { FormButtons, Needed, Optional } from "../../components/ui";
import { useSaveRecord } from "../../data/mutations";
import { type Order, keys, useFactories, useOrganizations } from "../../data/queries";
import { formValues, orNull } from "../../lib/forms";
import { canChangeFactory, canRemoveFactory } from "../../lib/statusFlow";
import { NewOrganizationForm } from "../organizations/OrganizationsPage";
import { NeededByAndRaceFields, neededByAndRaceRow } from "./OrderRace";
import { FactoryOptions, ShippingFields, shippingDetails, shippingRow, showsFactory, showsFactoryOrderId } from "./orderParts";

// `forOrganization`: a new order started from an organization's page (Create an order), which has it chosen and goes
// back there on Cancel.
export function OrderForm({ order, forOrganization }: { order?: Order; forOrganization?: string }) {
  const save = useSaveRecord("orders");
  const organizations = useOrganizations();
  const factories = useFactories();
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
            // The add-ons aren't here: they're ticked with the order's items (see OrderLines).
            ...neededByAndRaceRow(v),
            // The factory order ID and the shipping details are added later in the workflow, not with a new order.
            // While it's New they aren't in the form at all (see showsFactoryOrderId), so they're left as they are.
            ...(order && showsFactoryOrderId(order) && { factory_order_id: orNull(v.factory_order_id) }),
            ...(order && shippingDetails(order) && shippingRow(v)),
            // A new order starts New, with no factory: the database sets them.
            // The status changes from the buttons at the top of the order page, not here.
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
        {/* Optional: an order can be added before its club is known, but it can't be sent to a factory without one. */}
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
        <NeededByAndRaceFields order={order} />
        {order ? (
          <>
            {/* A New order gets its factory from Send to factory, so the form doesn't offer it. */}
            {showsFactory(order) && (
              <label>
                <Optional>Factory</Optional>
                <select name="factory_id" key={factories.data ? "ready" : "loading"} defaultValue={order.factory_id ?? ""} disabled={!canChangeFactory(order)}>
                  <FactoryOptions allowNone={!order.factory_id || canRemoveFactory(order)} />
                </select>
              </label>
            )}
            {showsFactory(order) && canChangeFactory(order) && (
              <p className="muted small">Another factory gets the order as Sent to factory, and its job sheet or PI and its artwork need approving again.</p>
            )}
            <p className="muted small">Change the order&apos;s status from the buttons at the top of the page.</p>
          </>
        ) : (
          <p className="muted small">
            The order starts as New. Once it&apos;s complete, send it to a factory.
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
