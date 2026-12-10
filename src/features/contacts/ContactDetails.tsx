import { Dash, Optional } from "../../components/ui";
import { addressLines } from "../../lib/format";
import type { ContactDetails } from "./details";

// The phone and address fields and views, shared by the admins' Contacts page and the factory and club
// users' own Contacts page.

// required: address line 1, city and country must be filled in (an order's delivery address).
export function AddressInputs({ prefix = "", values, required = false }: { prefix?: "" | "delivery_"; values: Partial<Record<string, string | null>>; required?: boolean }) {
  const field = (name: string) => ({
    name: `${prefix}${name}`,
    autoComplete: "off",
    defaultValue: values[`${prefix}${name}`] ?? "",
    required: required && ["address_line1", "city", "country"].includes(name),
  });
  return (
    <>
      <label>
        Address line 1
        <input {...field("address_line1")} placeholder="Street and number" />
      </label>
      <label>
        Address line 2
        <input {...field("address_line2")} placeholder="Apartment, suite, building…" />
      </label>
      <div className="field-row">
        <label>
          City
          <input {...field("city")} />
        </label>
        <label>
          Postal code
          <input {...field("postal_code")} />
        </label>
      </div>
      <div className="field-row">
        <label>
          State / region
          <input {...field("state")} />
        </label>
        <label>
          Country
          <input {...field("country")} />
        </label>
      </div>
    </>
  );
}

// The phone number and whether it's on WhatsApp.
export function PhoneInputs({ contact }: { contact?: Pick<ContactDetails, "phone" | "whatsapp"> }) {
  return (
    <div className="field-row contact-phone">
      <label>
        <Optional>Phone</Optional>
        <input name="phone" type="tel" maxLength={50} autoComplete="off" defaultValue={contact?.phone ?? ""} placeholder="With the country code, e.g. +33 6 12 34 56 78" />
      </label>
      <label className="check">
        <input name="whatsapp" type="checkbox" defaultChecked={contact?.whatsapp ?? false} />
        On WhatsApp
      </label>
    </div>
  );
}

// The form fields; read them back with contactDetailsRow().
// No billing address for now: the columns stay in the database, untouched, in case it's needed later.
export function ContactDetailsFields({ contact }: { contact?: ContactDetails }) {
  const values = contact ?? {};
  return (
    <>
      <PhoneInputs contact={contact} />
      <fieldset className="stack">
        <legend>
          Address <span className="muted">(optional; with an address, the phone is needed)</span>
        </legend>
        <AddressInputs values={values} />
      </fieldset>
    </>
  );
}

// A phone number to call, with a WhatsApp link when it's on WhatsApp.
export function Phone({ contact }: { contact: Pick<ContactDetails, "phone" | "whatsapp"> }) {
  if (!contact.phone) return <Dash />;
  const digits = contact.phone.replace(/[^\d]/g, "");
  return (
    <span className="phone">
      <a href={`tel:${contact.phone.replace(/[^\d+]/g, "")}`}>{contact.phone}</a>
      {contact.whatsapp && digits && (
        <a className="badge whatsapp" href={`https://wa.me/${digits}`} target="_blank" rel="noreferrer" title="Open a WhatsApp chat">
          WhatsApp
        </a>
      )}
    </span>
  );
}

const Lines = ({ lines }: { lines: string[] }) =>
  lines.length ? (
    <>
      {lines.map((line) => (
        <div key={line}>{line}</div>
      ))}
    </>
  ) : (
    <Dash />
  );

export const DeliveryAddress = ({ contact }: { contact: ContactDetails }) => <Lines lines={addressLines(contact)} />;
