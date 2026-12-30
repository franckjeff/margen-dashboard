import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useNotice } from "../../components/Notice";
import { Dialog } from "../../components/Dialog";
import { FormButtons } from "../../components/ui";
import { invalidate } from "../../data/mutations";
import { keys } from "../../data/queries";
import { addressLines, addressMissing, fullName } from "../../lib/format";
import { formValues, orNull } from "../../lib/forms";
import { messageOf, supabase, unwrap } from "../../lib/supabase";
import { AddressFields } from "../contacts/ContactDetails";

// Where an organization's orders ship: its own address, or one of its people's (organizations.ship_to_contact_id,
// null for its own). Admins see and change it on the organization's page; the organization's club users on their
// Contacts page, where they can also change the organization's address. An order's delivery window offers it first.

const ADDRESS = ["address_line1", "address_line2", "city", "state", "postal_code", "country"] as const;
type AddressRow = Record<(typeof ADDRESS)[number], string | null>;
type Person = AddressRow & { id: string; first_name: string; last_name: string; phone: string | null };
type ShipsToData = {
  name: string;
  ship_to_contact_id: string | null;
  recipient_name: string | null;
  recipient_phone: string | null;
} & AddressRow & { people: Person[] };

// Line 1, city and country: what an order needs to ship (and the database checks for a person).
export const hasFullAddress = (a: { address_line1?: string | null; city?: string | null; country?: string | null }) => Boolean(a.address_line1?.trim() && a.city?.trim() && a.country?.trim());

export const shipsToKey = (organizationId: string) => [...keys.organizations, "shipsTo", organizationId] as const;

export function useShipsTo(organizationId: string) {
  return useQuery({
    queryKey: shipsToKey(organizationId),
    queryFn: async (): Promise<ShipsToData> => {
      const [org, links] = await Promise.all([
        supabase
          .from("organizations")
          .select(`name, ship_to_contact_id, recipient_name, recipient_phone, ${ADDRESS.join(", ")}`)
          .eq("id", organizationId)
          .single()
          .then(unwrap),
        supabase
          .from("organization_contacts")
          .select(`contact:contacts(id, first_name, last_name, phone, ${ADDRESS.join(", ")})`)
          .eq("organization_id", organizationId)
          .then(unwrap),
      ]);
      const people = (links as unknown as { contact: Person | null }[])
        .map((l) => l.contact)
        .filter((c): c is Person => Boolean(c))
        .sort((a, b) => fullName(a).localeCompare(fullName(b)));
      return { ...(org as unknown as Omit<ShipsToData, "people">), people };
    },
  });
}

// The address its orders ship to, as lines: recipient, address, phone.
function chosenLines(d: ShipsToData) {
  const person = d.ship_to_contact_id ? d.people.find((p) => p.id === d.ship_to_contact_id) : undefined;
  if (person) return { who: fullName(person), lines: addressLines(person), phone: person.phone, ok: hasFullAddress(person) };
  return { who: d.recipient_name, lines: addressLines(d), phone: d.recipient_phone, ok: hasFullAddress(d) };
}

// The section: where the orders ship, and Edit to change it. canEdit: admins, and the organization's club users.
// fact: a column of the card at the top of the organization's page, which shows its own address already.
export function ShipsTo({ organizationId, canEdit, yours = false, fact = false }: { organizationId: string; canEdit: boolean; yours?: boolean; fact?: boolean }) {
  const data = useShipsTo(organizationId);
  const [editing, setEditing] = useState(false);
  const d = data.data;
  const chosen = d ? chosenLines(d) : null;
  const person = d?.ship_to_contact_id ? d.people.find((p) => p.id === d.ship_to_contact_id) : undefined;

  return (
    <>
      <div className={fact ? "fact-head" : "section-head"}>
        {fact ? <h3>Orders ship to</h3> : <h2>Orders ship to</h2>}
        {canEdit && d && (
          <button type="button" className={fact ? "link-button" : "small"} aria-label={fact ? "Edit where orders ship" : undefined} onClick={() => setEditing(true)}>
            Edit
          </button>
        )}
      </div>
      {data.isPending ? (
        <p className="muted">Loading…</p>
      ) : data.isError || !d || !chosen ? (
        <p className="error">Couldn&apos;t load where the orders ship.</p>
      ) : chosen.ok && fact && !person ? (
        <>
          <p>Its own address.</p>
          <p className="muted small">New orders ship here unless an order is given another address.</p>
        </>
      ) : chosen.ok ? (
        <div className="ships-to">
          <span className="muted small">{person ? `${fullName(person)}'s address` : `${yours ? "Your organization" : "The organization"}'s address`}</span>
          {chosen.who && <strong>{chosen.who}</strong>}
          {chosen.lines.map((line) => (
            <span key={line}>{line}</span>
          ))}
          {chosen.phone && <span>{chosen.phone}</span>}
          <p className="muted small">New orders ship here unless an order is given another address. A shipped order keeps the address it shipped to.</p>
        </div>
      ) : (
        <p className="empty">
          {person
            ? `${fullName(person)} has no complete address any more.`
            : `No address yet. Add ${yours ? "your organization's" : "the organization's"} address, or choose one of its people's, with Edit.`}
        </p>
      )}
      {editing && d && <ShipsToDialog organizationId={organizationId} data={d} onClose={() => setEditing(false)} />}
    </>
  );
}

// Choosing where the orders ship, and changing the organization's own address.
function ShipsToDialog({ organizationId, data, onClose }: { organizationId: string; data: ShipsToData; onClose: () => void }) {
  const queryClient = useQueryClient();
  const { notify } = useNotice();
  const [choice, setChoice] = useState<string>(data.ship_to_contact_id ?? "organization");
  const [busy, setBusy] = useState(false);

  return (
    <Dialog title="Where orders ship" onClose={onClose}>
      <form
        className="stack"
        onSubmit={async (event) => {
          const v = formValues(event);
          const missing = addressMissing(v, { recipient: "recipient_name", phone: "recipient_phone" });
          if (missing.length) return notify("error", `The organization's address needs its ${missing.join(", ")}.`);
          if (choice === "organization" && !hasFullAddress(v)) return notify("error", "Add the organization's address (line 1, city and country), or choose one of its people.");
          const row = {
            recipient_name: orNull(v.recipient_name ?? ""),
            recipient_phone: orNull(v.recipient_phone ?? ""),
            ...Object.fromEntries(ADDRESS.map((f) => [f, orNull(v[f] ?? "")])),
            ship_to_contact_id: choice === "organization" ? null : choice,
          };
          setBusy(true);
          const { data: saved, error } = await supabase.from("organizations").update(row).eq("id", organizationId).select("id");
          setBusy(false);
          if (error) return notify("error", `Couldn't save: ${messageOf(error)}`);
          if (!saved?.length) return notify("error", "Nothing was saved. You may not have permission.");
          await invalidate(queryClient, "organizations");
          notify("success", "Saved where the orders ship.");
          onClose();
        }}
      >
        <fieldset className="choice-list">
          <legend>Orders ship to</legend>
          <label className="choice">
            <input type="radio" name="ship_to" checked={choice === "organization"} onChange={() => setChoice("organization")} />
            <span>
              <strong>{data.name}&apos;s address</strong>
              <span className="choice-line muted">Change it below.</span>
            </span>
          </label>
          {data.people.map((p) => {
            const ok = hasFullAddress(p);
            return (
              <label key={p.id} className={`choice${ok ? "" : " unavailable"}`}>
                <input type="radio" name="ship_to" disabled={!ok} checked={choice === p.id} onChange={() => setChoice(p.id)} />
                <span>
                  <strong>{fullName(p)}</strong>
                  {ok ? (
                    <>
                      {addressLines(p).map((line) => (
                        <span key={line} className="choice-line">
                          {line}
                        </span>
                      ))}
                      {p.phone && <span className="choice-line">{p.phone}</span>}
                    </>
                  ) : (
                    <span className="choice-line muted">No address yet.</span>
                  )}
                </span>
              </label>
            );
          })}
        </fieldset>
        <h3>{data.name}&apos;s address</h3>
        <AddressFields values={{ ...data, people: undefined } as unknown as Record<string, string | null>} recipient={{ name: "recipient_name", phone: "recipient_phone" }} />
        <FormButtons label="Save" cancel={onClose} busy={busy} />
      </form>
    </Dialog>
  );
}

// A club user's organizations, by name: the only ones the database lets them read (the one on their account, and every
// one their contact belongs to).
export function useMyOrganizations(enabled: boolean) {
  return useQuery({
    queryKey: [...keys.organizations, "mine"],
    queryFn: async (): Promise<{ id: string; name: string; currency: string }[]> =>
      unwrap(await supabase.from("organizations").select("id, name, currency").order("name")),
    enabled,
  });
}
