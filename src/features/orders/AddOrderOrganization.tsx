import { useState } from "react";
import { Dialog } from "../../components/Dialog";
import { SearchSelect, organizationOptions } from "../../components/SearchSelect";
import { FormButtons, Optional } from "../../components/ui";
import { NotChanged, useDbAction } from "../../data/mutations";
import { useOrganizations, type Order } from "../../data/queries";
import { formValues, orNull } from "../../lib/forms";
import { isDuplicate, supabase, unwrap } from "../../lib/supabase";
import { useNotice } from "../../components/Notice";
import { OrganizationNameField, duplicateOf } from "../organizations/duplicates";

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

type Choice = { organization_id: string } | { name: string; state: string | null; country: string | null };

function OrganizationDialog({ order, onClose }: { order: Order; onClose: () => void }) {
  const organizations = useOrganizations();
  const { notify } = useNotice();
  // Picking from the list, or adding a new organization.
  const [adding, setAdding] = useState(false);
  const id = order.margen_order_id;

  const link = useDbAction<Choice>({
    tables: ["orders", "organizations"],
    run: async (choice) => {
      let organizationId: string;
      if ("organization_id" in choice) organizationId = choice.organization_id;
      else {
        const added = await supabase.from("organizations").insert({ name: choice.name, state: choice.state, country: choice.country }).select("id").single();
        if (added.error)
          throw isDuplicate(added.error) ? new NotChanged(`${choice.name} is already an organization: use it instead of adding it again.`) : added.error;
        organizationId = added.data.id;
      }
      unwrap(await supabase.from("orders").update({ organization_id: organizationId }).eq("id", order.id).select("id"));
    },
    success: (choice) =>
      "organization_id" in choice
        ? `Order ${id} is now for ${organizations.data?.find((o) => o.id === choice.organization_id)?.name ?? "that organization"}.`
        : `Added ${choice.name}, and linked order ${id} to it.`,
    failure: () => `Couldn't link order ${id} to an organization`,
  });

  return (
    <Dialog title="Add organization" onClose={onClose}>
      <form
        className="stack"
        onSubmit={(event) => {
          const v = formValues(event);
          if (adding) {
            if (!v.name) return notify("error", "The organization needs a name.");
            const same = duplicateOf(v.name, organizations.data ?? []);
            if (same) return notify("error", `${same.name} is already an organization: use it instead of adding it again.`);
            link.mutate({ name: v.name, state: orNull(v.state), country: orNull(v.country) }, { onSuccess: onClose });
          } else {
            if (!v.organization_id) return notify("error", "Choose an organization from the list, or add a new one.");
            link.mutate({ organization_id: v.organization_id }, { onSuccess: onClose });
          }
        }}
      >
        <p className="muted small">Choose who order {id} is for. Its organization&apos;s default contact gets the emails about it.</p>
        {adding ? (
          <>
            <OrganizationNameField
              orgs={organizations.data ?? []}
              autoFocus
              act={(o) => (
                <button type="button" className="link-button" disabled={link.isPending} onClick={() => link.mutate({ organization_id: o.id }, { onSuccess: onClose })}>
                  Use this one
                </button>
              )}
            />
            <label>
              <Optional>State</Optional>
              <input name="state" autoComplete="off" placeholder="e.g. Hawaii" />
            </label>
            <label>
              <Optional>Country</Optional>
              <input name="country" autoComplete="off" placeholder="e.g. United States" />
            </label>
            <p className="small">
              <button type="button" className="link-button" onClick={() => setAdding(false)}>
                Choose an existing organization instead
              </button>
            </p>
          </>
        ) : (
          <>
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
          </>
        )}
        <FormButtons label={adding ? "Add and link" : "Link organization"} cancel={onClose} busy={link.isPending} />
      </form>
    </Dialog>
  );
}
