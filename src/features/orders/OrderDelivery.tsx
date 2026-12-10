import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { useNotice } from "../../components/Notice";
import { Dialog } from "../../components/Dialog";
import { Dash, FormButtons, OrDash, Optional } from "../../components/ui";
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

// Where an order can ship: the club's own address, then each of its contacts (the default one first). Contacts
// without an address are listed too, greyed out, so it's clear why they can't be chosen.
type Source = { key: string; title: string; lines: string[]; name: string | null; phone: string | null; values: Partial<Delivery> };
type SourceContact = Pick<Tables<"contacts">, "id" | "first_name" | "last_name" | "phone" | "address_line1" | "address_line2" | "city" | "state" | "postal_code" | "country">;

async function deliverySources(organizationId: string): Promise<Source[]> {
  const [org, links] = await Promise.all([
    supabase.from("organizations").select("name, recipient_name, recipient_phone, address_line1, address_line2, city, state, postal_code, country").eq("id", organizationId).single().then(unwrap),
    supabase
      .from("organization_contacts")
      .select("is_default, contact:contacts(id, first_name, last_name, phone, address_line1, address_line2, city, state, postal_code, country)")
      .eq("organization_id", organizationId)
      .then(unwrap),
  ]);
  const sources: Source[] = [
    {
      key: "club",
      title: `${org.name} (the club's address)`,
      lines: addressLines(org),
      name: org.recipient_name,
      phone: org.recipient_phone,
      values: {
        delivery_name: org.recipient_name,
        delivery_phone: org.recipient_phone,
        delivery_address_line1: org.address_line1,
        delivery_address_line2: org.address_line2,
        delivery_city: org.city,
        delivery_state: org.state,
        delivery_postal_code: org.postal_code,
        delivery_country: org.country,
      },
    },
  ];
  const contacts = (links as { is_default: boolean; contact: SourceContact | null }[])
    .filter((l) => l.contact)
    .sort((a, b) => Number(b.is_default) - Number(a.is_default) || fullName(a.contact!).localeCompare(fullName(b.contact!)));
  for (const { is_default, contact } of contacts) {
    const c = contact!;
    sources.push({
      key: c.id,
      title: `${fullName(c)}${is_default ? " (default contact)" : ""}`,
      lines: addressLines(c),
      name: null,
      phone: c.phone,
      values: {
        delivery_name: fullName(c) || null,
        delivery_phone: c.phone,
        delivery_address_line1: c.address_line1,
        delivery_address_line2: c.address_line2,
        delivery_city: c.city,
        delivery_state: c.state,
        delivery_postal_code: c.postal_code,
        delivery_country: c.country,
      },
    });
  }
  return sources;
}

// What Ready for prod needs: a recipient, their phone, and address line 1, city and country (the database checks the
// same). Lists what's missing, empty when nothing is.
const NEEDED: [keyof Delivery, string][] = [
  ["delivery_name", "recipient"],
  ["delivery_phone", "phone"],
  ["delivery_address_line1", "address line 1"],
  ["delivery_city", "city"],
  ["delivery_country", "country"],
];
export const missingDelivery = (d: Partial<Delivery>) => NEEDED.filter(([f]) => !d[f]?.trim()).map(([, label]) => label);
const complete = (d: Partial<Delivery>) => missingDelivery(d).length === 0;
export const deliveryMissing = (order: Order) => missingDelivery(deliveryOf(order));

export function OrderDelivery({ order, canEdit }: { order: Order; canEdit: boolean }) {
  const [open, setOpen] = useState(false);
  const delivery = deliveryOf(order);
  const filled = hasDelivery(delivery);
  return (
    <>
      <div className="section-head">
        <h2>Order delivery</h2>
        {canEdit && filled && (
          <button type="button" className="small" onClick={() => setOpen(true)}>
            Edit
          </button>
        )}
      </div>
      {filled ? (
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
        // With nothing yet, the way in is a link, like Add organization on Order details.
        <p className="empty">
          {canEdit ? (
            <>
              No delivery details yet.{" "}
              <button type="button" className="link-button" onClick={() => setOpen(true)}>
                Add delivery details
              </button>
            </>
          ) : (
            "No delivery details yet. MARGEN adds where this order is shipped."
          )}
        </p>
      )}
      {open && <DeliveryDialog order={order} editing={filled} onClose={() => setOpen(false)} />}
    </>
  );
}

// A window, like Add organization's: choose the club's address or one of its contacts', or type an address. Editing
// opens on the typed details, with the same way back to the list.
function DeliveryDialog({ order, editing, onClose }: { order: Order; editing: boolean; onClose: () => void }) {
  const { notify } = useNotice();
  const id = order.margen_order_id;
  const sources = useQuery({
    queryKey: ["delivery-sources", order.organization_id],
    queryFn: () => deliverySources(order.organization_id!),
    enabled: Boolean(order.organization_id),
  });
  const usable = (sources.data ?? []).filter((source) => complete(source.values));
  // Choosing from the list, or typing; editing starts on what the order has. Undefined until the list is known.
  const [typing, setTyping] = useState<boolean | undefined>(editing || !order.organization_id ? true : undefined);
  const showTyping = typing ?? (sources.isSuccess ? usable.length === 0 : false);
  // What the typed form starts from: the order's details, or a choice from the list to adjust.
  const [start, setStart] = useState<Partial<Delivery>>(deliveryOf(order));
  const [startKey, setStartKey] = useState(0);
  const [note, setNote] = useState(order.delivery_note ?? "");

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

  const row = (d: Partial<Delivery>) => Object.fromEntries(FIELDS.map((f) => [f, orNull(d[f] ?? "")])) as TablesUpdate<"orders">;

  return (
    <Dialog title={editing ? "Edit delivery details" : "Add delivery details"} onClose={onClose}>
      <form
        key={startKey}
        className="stack"
        onSubmit={(event) => {
          const v = formValues(event);
          if (showTyping) return save.mutate(row(v as Partial<Delivery>), { onSuccess: onClose });
          const chosen = usable.find((source) => source.key === v.source);
          if (!chosen) return notify("error", "Choose an address from the list, or type one.");
          save.mutate(row({ ...chosen.values, delivery_note: note }), { onSuccess: onClose });
        }}
      >
        <p className="muted small">Where order {id} ships. The factory assigned to it sees these details, and so does the club.</p>
        {showTyping ? (
          <>
            <div className="field-row">
              <label>
                Recipient
                <input name="delivery_name" required maxLength={200} autoComplete="off" defaultValue={start.delivery_name ?? ""} placeholder="Who receives the parcel" />
              </label>
              <label>
                Phone
                <input name="delivery_phone" required type="tel" maxLength={50} autoComplete="off" defaultValue={start.delivery_phone ?? ""} placeholder="With the country code" />
              </label>
            </div>
            <AddressInputs prefix="delivery_" values={start} required />
            <label>
              <Optional>Shipping note</Optional>
              <textarea name="delivery_note" rows={3} maxLength={1000} defaultValue={note} placeholder="e.g. Deliver to the boat shed, call before arriving" />
            </label>
            <p className="muted small">The recipient, phone, address line 1, city and country are all needed.</p>
            {order.organization_id ? (
              usable.length > 0 ? (
                <p className="small">
                  <button type="button" className="link-button" onClick={() => setTyping(false)}>
                    Choose the club&apos;s address or a contact&apos;s instead
                  </button>
                </p>
              ) : (
                sources.isSuccess && (
                  <p className="muted small">
                    Neither the club nor its contacts have a complete address with a recipient and phone yet, so type it here. Add one on the organization or contact page to choose it next time.
                  </p>
                )
              )
            ) : (
              <p className="muted small">Link the order to an organization to choose the club&apos;s address or one of its contacts&apos;.</p>
            )}
          </>
        ) : sources.isPending ? (
          <p className="muted">Loading the club&apos;s addresses…</p>
        ) : sources.isError ? (
          <p className="error">Couldn&apos;t load the club&apos;s addresses. Type the address instead.</p>
        ) : (
          <>
            <fieldset className="choice-list">
              <legend>Ship to</legend>
              {(sources.data ?? []).map((source) => {
                const ok = complete(source.values);
                return (
                  <label key={source.key} className={`choice${ok ? "" : " unavailable"}`}>
                    <input type="radio" name="source" value={source.key} disabled={!ok} defaultChecked={usable[0]?.key === source.key} />
                    <span>
                      <strong>{source.title}</strong>
                      {ok && source.name && <span className="choice-line">{source.name}</span>}
                      {source.lines.map((line) => (
                        <span key={line} className="choice-line">
                          {line}
                        </span>
                      ))}
                      {ok && source.phone && <span className="choice-line">{source.phone}</span>}
                      {!ok && <span className="choice-line muted">Can&apos;t be chosen: no {missingDelivery(source.values).join(", no ")}.</span>}
                    </span>
                  </label>
                );
              })}
            </fieldset>
            <label>
              <Optional>Shipping note</Optional>
              <textarea rows={3} maxLength={1000} value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. Deliver to the boat shed, call before arriving" />
            </label>
            <p className="small">
              Not in the list, or different for this order?{" "}
              <button
                type="button"
                className="link-button"
                onClick={() => {
                  // Start the typed form from the chosen address, if any, so it only needs changing.
                  const picked = (document.querySelector<HTMLInputElement>("input[name=source]:checked")?.value ?? "");
                  const chosen = usable.find((source) => source.key === picked);
                  setStart(chosen ? { ...chosen.values } : deliveryOf(order));
                  setStartKey((n) => n + 1);
                  setTyping(true);
                }}
              >
                Type an address
              </button>
            </p>
          </>
        )}
        <FormButtons label={showTyping ? (editing ? "Save changes" : "Add delivery details") : "Use this address"} cancel={onClose} busy={save.isPending} />
      </form>
    </Dialog>
  );
}
