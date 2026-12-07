import { useState } from "react";
import { useNotice } from "../../components/Notice";
import { Dash, OrDash, Optional } from "../../components/ui";
import { expectRows, useDbAction } from "../../data/mutations";
import type { Order } from "../../data/queries";
import type { Tables, TablesUpdate } from "../../lib/database.types";
import { addressLines, fullName } from "../../lib/format";
import { formValues, orNull } from "../../lib/forms";
import { supabase, unwrap } from "../../lib/supabase";
import { AddressInputs } from "../contacts/ContactDetails";

// Where an order goes: who receives it, their phone, the delivery address and a shipping note. Admins fill them in;
// the order's factory and club read them. The database lets nobody else change them.

const FIELDS = [
  "delivery_name",
  "delivery_phone",
  "delivery_address_line1",
  "delivery_address_line2",
  "delivery_city",
  "delivery_state",
  "delivery_postal_code",
  "delivery_country",
  "delivery_note",
] as const;
type Delivery = Record<(typeof FIELDS)[number], string | null>;

const deliveryOf = (order: Order): Delivery => Object.fromEntries(FIELDS.map((f) => [f, order[f] ?? null])) as Delivery;

export const deliveryAddressLines = (d: Delivery) =>
  addressLines({
    address_line1: d.delivery_address_line1,
    address_line2: d.delivery_address_line2,
    city: d.delivery_city,
    state: d.delivery_state,
    postal_code: d.delivery_postal_code,
    country: d.delivery_country,
  });

export const hasDelivery = (d: Delivery) => FIELDS.some((f) => d[f]);

// The club's default contact, as delivery details, for an admin to start from.
async function clubDefaultDelivery(organizationId: string): Promise<Partial<Delivery> | null> {
  const row = unwrap(
    await supabase
      .from("organization_contacts")
      .select("contact:contacts(first_name, last_name, phone, address_line1, address_line2, city, state, postal_code, country)")
      .eq("organization_id", organizationId)
      .eq("is_default", true)
      .maybeSingle(),
  ) as { contact: Pick<Tables<"contacts">, "first_name" | "last_name" | "phone" | "address_line1" | "address_line2" | "city" | "state" | "postal_code" | "country"> | null } | null;
  const c = row?.contact;
  if (!c) return null;
  return {
    delivery_name: fullName(c) || null,
    delivery_phone: c.phone,
    delivery_address_line1: c.address_line1,
    delivery_address_line2: c.address_line2,
    delivery_city: c.city,
    delivery_state: c.state,
    delivery_postal_code: c.postal_code,
    delivery_country: c.country,
  };
}

export function OrderDelivery({ order, canEdit }: { order: Order; canEdit: boolean }) {
  const [editing, setEditing] = useState(false);
  const delivery = deliveryOf(order);
  return (
    <>
      <div className="section-head">
        <h2>Order delivery</h2>
        {canEdit && !editing && (
          <button type="button" className="small" onClick={() => setEditing(true)}>
            {hasDelivery(delivery) ? "Edit" : "Add delivery details"}
          </button>
        )}
      </div>
      {editing ? (
        <DeliveryForm order={order} close={() => setEditing(false)} />
      ) : hasDelivery(delivery) ? (
        <dl className="details across">
          <div>
            <dt>Recipient</dt>
            <dd>
              <OrDash>{delivery.delivery_name}</OrDash>
            </dd>
          </div>
          <div>
            <dt>Phone</dt>
            <dd>
              <OrDash>{delivery.delivery_phone}</OrDash>
            </dd>
          </div>
          <div>
            <dt>Address</dt>
            <dd>{deliveryAddressLines(delivery).length ? deliveryAddressLines(delivery).map((line) => <div key={line}>{line}</div>) : <Dash />}</dd>
          </div>
          <div>
            <dt>Shipping note</dt>
            <dd className="pre-line">
              <OrDash>{delivery.delivery_note}</OrDash>
            </dd>
          </div>
        </dl>
      ) : (
        <p className="empty">{canEdit ? "No delivery details yet. Add where the factory should ship this order." : "No delivery details yet. MARGEN adds where this order is shipped."}</p>
      )}
    </>
  );
}

function DeliveryForm({ order, close }: { order: Order; close: () => void }) {
  const { notify } = useNotice();
  const [values, setValues] = useState<Partial<Delivery>>(deliveryOf(order));
  // Bumped when the club's contact is filled in, so the boxes show the new values.
  const [filled, setFilled] = useState(0);
  const [filling, setFilling] = useState(false);
  const id = order.margen_order_id;
  const save = useDbAction({
    tables: ["orders"],
    run: async (changes: TablesUpdate<"orders">) =>
      expectRows(
        unwrap(await supabase.from("orders").update(changes).eq("id", order.id).select("id")),
        `Order ${id} wasn't changed. You may not have permission.`,
      ),
    success: () => `Saved the delivery details of order ${id}.`,
    failure: () => `Couldn't save the delivery details of order ${id}`,
  });

  const fillFromClub = async () => {
    if (!order.organization_id) return;
    setFilling(true);
    try {
      const found = await clubDefaultDelivery(order.organization_id);
      if (!found) return notify("error", "The club has no default contact to fill in from.");
      setValues((v) => ({ ...v, ...found }));
      setFilled((n) => n + 1);
    } catch (error) {
      notify("error", `Couldn't read the club's contact: ${error instanceof Error ? error.message : String(error)}`);
    } finally {
      setFilling(false);
    }
  };

  return (
    <form
      key={filled}
      className="stack"
      onSubmit={(event) => {
        const v = formValues(event);
        save.mutate(Object.fromEntries(FIELDS.map((f) => [f, orNull(v[f])])) as TablesUpdate<"orders">, { onSuccess: close });
      }}
    >
      {order.organization_id && (
        <p className="muted small">
          <button type="button" className="small" disabled={filling} onClick={fillFromClub}>
            {filling ? "Filling in…" : "Fill in from the club's default contact"}
          </button>{" "}
          Then change anything that's different for this order.
        </p>
      )}
      <div className="field-row">
        <label>
          <Optional>Recipient</Optional>
          <input name="delivery_name" maxLength={200} autoComplete="off" defaultValue={values.delivery_name ?? ""} placeholder="Who receives the parcel" />
        </label>
        <label>
          <Optional>Phone</Optional>
          <input name="delivery_phone" type="tel" maxLength={50} autoComplete="off" defaultValue={values.delivery_phone ?? ""} placeholder="With the country code" />
        </label>
      </div>
      <AddressInputs prefix="delivery_" values={values} />
      <label>
        <Optional>Shipping note</Optional>
        <textarea name="delivery_note" rows={3} maxLength={1000} defaultValue={values.delivery_note ?? ""} placeholder="e.g. Deliver to the boat shed, call before arriving" />
      </label>
      <p className="muted small">The factory assigned to this order sees these details, and so does the club.</p>
      <div className="form-actions">
        <button type="submit" className="primary" disabled={save.isPending}>
          {save.isPending ? "Saving…" : "Save delivery"}
        </button>
        <button type="button" onClick={close}>
          Cancel
        </button>
      </div>
    </form>
  );
}
