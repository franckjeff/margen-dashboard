import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Dialog } from "../../components/Dialog";
import { useNotice } from "../../components/Notice";
import { FormButtons, Optional, loadingState } from "../../components/ui";
import { invalidate } from "../../data/mutations";
import { keys, useOrdersOf } from "../../data/queries";
import { addressLines, addressMessage, addressMissing, formatDate, plural } from "../../lib/format";
import { formValues, orNull } from "../../lib/forms";
import { messageOf, supabase, unwrap } from "../../lib/supabase";
import { asCurrency, currencyName } from "../prices/pricing";
import { Address, AddressFields } from "../contacts/ContactDetails";
import { CurrentOrders, isCurrent } from "../orders/CurrentOrders";
import { ShipsTo } from "../organizations/ShipsTo";

// The card at the top of My factory and My organization: its current orders and its details, with Edit for the factory's
// or organization's address, and a factory's description. The name stays with admins (the database refuses it).

type Kind = "factory" | "organization";
const ADDRESS = ["recipient_name", "recipient_phone", "address_line1", "address_line2", "city", "state", "postal_code", "country"] as const;
type DetailsRow = { id: string; name: string; description?: string | null; currency?: string } & Record<(typeof ADDRESS)[number], string | null>;

const TABLE = { factory: "factories", organization: "organizations" } as const;
const WORD = { factory: "factory", organization: "organization" } as const;

// The factory's or organization's own row. Factory users see only their own factory.
export function useMyDetails(kind: Kind, id?: string) {
  return useQuery({
    queryKey: [...(kind === "factory" ? keys.factories : keys.organizations), "mine", id ?? ""],
    enabled: kind === "factory" || Boolean(id),
    queryFn: async () => {
      const columns = `id, name, ${kind === "factory" ? "description, " : "currency, "}${ADDRESS.join(", ")}`;
      const query = supabase.from(TABLE[kind]).select(columns);
      const rows = unwrap(await (id ? query.eq("id", id) : query).limit(1)) as unknown as DetailsRow[];
      return rows[0] ?? null;
    },
  });
}

// The card at the top: its current orders, then its details, address, and description or where its orders ship.
// emailsTo: who gets the app's emails.
export function MyDetails({ kind, id, emailsTo }: { kind: Kind; id?: string; emailsTo?: string }) {
  const details = useMyDetails(kind, id);
  const [editing, setEditing] = useState(false);
  const d = details.data;
  const factory = kind === "factory";
  const edit = (what: string) => (
    <button type="button" className="link-button" aria-label={`Edit ${what}`} onClick={() => setEditing(true)}>
      Edit
    </button>
  );
  if (!d)
    return (
      <section className="card" aria-label="Current orders and details">
        <div className="record-top">{details.isPending ? <p className="muted">Loading…</p> : <p className="error">Couldn&apos;t load your {WORD[kind]}.</p>}</div>
      </section>
    );

  return (
    <section className="card" aria-label="Current orders and details">
      <MyOrders kind={kind} id={d.id} />
      <div className="record-facts">
        <div>
          <h3>Details</h3>
          <dl className="facts">
            {/* Set by MARGEN: what the organization's orders are priced in. */}
            {!factory && (
              <div>
                <dt>Prices in</dt>
                <dd>{currencyName(asCurrency(d.currency))}</dd>
              </div>
            )}
            <div>
              <dt>Gets the emails</dt>
              <dd>{emailsTo ?? <span className="muted">Nobody yet</span>}</dd>
            </div>
          </dl>
        </div>
        <div>
          <div className="fact-head">
            <h3>Address</h3>
            {edit("address")}
          </div>
          {addressLines(d).length ? (
            <Address of={d} lines={addressLines(d)} />
          ) : (
            <p className="muted">No address yet. Add it with Edit{factory ? ", so MARGEN knows where to send samples and paperwork." : "."}</p>
          )}
        </div>
        <div>
          {factory ? (
            <>
              <div className="fact-head">
                <h3>Description</h3>
                {edit("description")}
              </div>
              {d.description ? <p className="pre-line">{d.description}</p> : <p className="muted">None yet. Say what you make and how you work.</p>}
            </>
          ) : (
            <ShipsTo organizationId={d.id} yours />
          )}
        </div>
      </div>
      {editing && <DetailsDialog kind={kind} details={d} onClose={() => setEditing(false)} />}
    </section>
  );
}

// Its orders still being worked on, each with how far it is.
function MyOrders({ kind, id }: { kind: Kind; id: string }) {
  const factory = kind === "factory";
  const orders = useOrdersOf(factory ? "factory_id" : "organization_id", id, true);
  const current = (orders.data ?? []).filter(isCurrent);
  return (
    <div className="record-top">
      <div className="fact-head">
        <h3>Current orders</h3>
        {current.length > 0 && <span className="muted">{plural(current.length, "order")}</span>}
      </div>
      {loadingState([orders]) ??
        (current.length ? (
          <CurrentOrders
            orders={current}
            reader={factory ? "factory" : "club"}
            about={(o) => (factory ? (o.factory_order_id ? `Your order ID: ${o.factory_order_id}` : "No order ID of yours yet") : `Added ${formatDate(o.created_at)}`)}
          />
        ) : (
          <p className="muted">{factory ? "No orders for you to make right now." : "No orders being made right now."}</p>
        ))}
    </div>
  );
}

function DetailsDialog({ kind, details, onClose }: { kind: Kind; details: DetailsRow; onClose: () => void }) {
  const queryClient = useQueryClient();
  const { notify } = useNotice();
  const [busy, setBusy] = useState(false);
  return (
    <Dialog title={`Edit your ${WORD[kind]}`} onClose={onClose}>
      <form
        className="stack"
        onSubmit={async (event) => {
          const v = formValues(event);
          const missing = addressMissing(v, { recipient: "recipient_name", phone: "recipient_phone" });
          if (missing.length) return notify("error", addressMessage(missing));
          const address = Object.fromEntries(ADDRESS.map((k) => [k, orNull(v[k] ?? "")])) as Record<(typeof ADDRESS)[number], string | null>;
          setBusy(true);
          const { data: saved, error } =
            kind === "factory"
              ? await supabase.from("factories").update({ ...address, description: orNull(v.description ?? "") }).eq("id", details.id).select("id")
              : await supabase.from("organizations").update(address).eq("id", details.id).select("id");
          setBusy(false);
          if (error) return notify("error", `Couldn't save: ${messageOf(error)}`);
          if (!saved?.length) return notify("error", "Nothing was saved. You may not have permission.");
          await invalidate(queryClient, TABLE[kind]);
          notify("success", `Saved ${details.name}.`);
          onClose();
        }}
      >
        <p className="muted">{details.name}&apos;s name is set by MARGEN. Ask them if it needs changing.</p>
        {kind === "factory" && (
          <label>
            <Optional>Description</Optional>
            <textarea name="description" rows={2} defaultValue={details.description ?? ""} placeholder="What you make, how you work…" />
          </label>
        )}
        <AddressFields values={details} recipient={{ name: "recipient_name", phone: "recipient_phone" }} />
        <FormButtons label="Save" cancel={onClose} busy={busy} />
      </form>
    </Dialog>
  );
}
