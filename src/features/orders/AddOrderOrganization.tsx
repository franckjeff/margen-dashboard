import { useState } from "react";
import { Dialog } from "../../components/Dialog";
import { SearchSelect, organizationOptions } from "../../components/SearchSelect";
import { FormButtons } from "../../components/ui";
import { useDbAction } from "../../data/mutations";
import { useOrganizations, type Order } from "../../data/queries";
import { formValues } from "../../lib/forms";
import { supabase, unwrap } from "../../lib/supabase";
import { useNotice } from "../../components/Notice";
import { NewOrganizationForm } from "../organizations/OrganizationsPage";

// "Add organization", shown under Organization on an order that has none (admins only): a window to pick an existing
// organization, or to add a new one, and link it to the order in one go.
export function AddOrderOrganization({ order }: { order: Order }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className="link-button" onClick={() => setOpen(true)}>
        Add organization
      </button>
      {open && <OrganizationDialog order={order} onClose={() => setOpen(false)} />}
    </>
  );
}

type Choice = { organization_id: string };

function OrganizationDialog({ order, onClose }: { order: Order; onClose: () => void }) {
  const organizations = useOrganizations();
  const { notify } = useNotice();
  // Picking from the list, or adding a new organization.
  const [adding, setAdding] = useState(false);
  const id = order.margen_order_id;

  const link = useDbAction<Choice>({
    tables: ["orders", "organizations"],
    run: async (choice) => {
      unwrap(await supabase.from("orders").update({ organization_id: choice.organization_id }).eq("id", order.id).select("id"));
    },
    success: (choice) => `Order ${id} is now for ${organizations.data?.find((o) => o.id === choice.organization_id)?.name ?? "the new organization"}.`,
    failure: () => `Couldn't link order ${id} to an organization`,
  });

  return (
    <Dialog title="Add organization" onClose={onClose}>
      {adding ? (
        // The same form as Add organization on the Organizations page, then the order is linked to it.
        <NewOrganizationForm
          submitLabel="Add and link"
          intro={
            <p className="small">
              <button type="button" className="link-button" onClick={() => setAdding(false)}>
                Choose an existing organization instead
              </button>
            </p>
          }
          onCancel={onClose}
          onAdded={async (organizationId) => {
            await link.mutateAsync({ organization_id: organizationId }).catch(() => undefined);
            onClose();
          }}
        />
      ) : (
        <form
          className="stack"
          onSubmit={(event) => {
            const v = formValues(event);
            if (!v.organization_id) return notify("error", "Choose an organization from the list, or add a new one.");
            link.mutate({ organization_id: v.organization_id }, { onSuccess: onClose });
          }}
        >
          <p className="muted small">Choose who order {id} is for. The person who gets its emails is told about the order.</p>
          <SearchSelect
            name="organization_id"
            label="Organization"
            options={organizationOptions(organizations.data)}
            emptyLabel="No organization"
            disabled={organizations.isPending}
            key={organizations.data ? "ready" : "loading"}
          />
          <p className="small">
            Not in the list?{" "}
            <button type="button" className="link-button" onClick={() => setAdding(true)}>
              Add a new organization
            </button>
          </p>
          <FormButtons label="Link organization" cancel={onClose} busy={link.isPending} />
        </form>
      )}
    </Dialog>
  );
}
