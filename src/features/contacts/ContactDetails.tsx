import { PlaceInputs } from "../../components/PlaceInputs";
import { Dash, Optional } from "../../components/ui";
import { addressLines } from "../../lib/format";
import type { ContactDetails } from "./details";

// The phone and address fields and views, shared by the admins' Contacts page and the factory and club
// users' own Contacts page.

// Every address in the Dashboard, the same everywhere: an organization's, an order's delivery details, a contact's and
// an athlete's. The recipient and phone come first, then the address; once any part is filled in, the starred fields
// are needed (addressMissing() checks them on save). For a contact or athlete the recipient is the person, at the phone
// given above, so there's no recipient box. required: the whole address is needed (an order's delivery details).
export function AddressFields({
  prefix = "",
  values,
  recipient,
  required = false,
}: {
  prefix?: "" | "delivery_";
  values: Partial<Record<string, string | null>>;
  recipient: { name: string; phone: string } | "person";
  required?: boolean;
}) {
  return (
    <fieldset className="stack address-fields">
      <legend>
        Address {!required && <span className="muted">(optional)</span>}
      </legend>
      {recipient === "person" ? (
        <p className="muted small">Deliveries go to this person, at the phone number above.</p>
      ) : (
        <div className="field-row">
          <label>
            <Needed>Recipient</Needed>
            <input name={recipient.name} required={required} maxLength={200} autoComplete="off" defaultValue={values[recipient.name] ?? ""} placeholder="Who receives deliveries" />
          </label>
          <label>
            <Needed>Phone</Needed>
            <input name={recipient.phone} required={required} type="tel" maxLength={50} autoComplete="off" defaultValue={values[recipient.phone] ?? ""} placeholder="With the country code" />
          </label>
        </div>
      )}
      <AddressInputs prefix={prefix} values={values} required={required} />
      <p className="muted small">
        * {required ? "Needed." : `Needed once there's an address${recipient === "person" ? ", with the phone above" : ""}.`}
      </p>
    </fieldset>
  );
}

// An address field needed once there's an address (or always, for an order's delivery details): its label with a *.
// Its own note under the address explains it, so it doesn't add "* Needed." above the form's buttons.
const Needed = ({ children }: { children: string }) => (
  <span>
    {children} <span className="muted">*</span>
  </span>
);

// The address lines themselves, inside AddressFields. required: address line 1, city and country must be filled in.
export function AddressInputs({ prefix = "", values, required = false }: { prefix?: string; values: Partial<Record<string, string | null>>; required?: boolean }) {
  const field = (name: string) => ({
    name: `${prefix}${name}`,
    autoComplete: "off",
    defaultValue: values[`${prefix}${name}`] ?? "",
    required: required && ["address_line1", "city", "country"].includes(name),
  });
  return (
    <>
      <label>
        <Needed>Address line 1</Needed>
        <input {...field("address_line1")} placeholder="Street and number" />
      </label>
      <label>
        Address line 2
        <input {...field("address_line2")} placeholder="Apartment, suite, building…" />
      </label>
      <div className="field-row">
        <label>
          <Needed>City</Needed>
          <input {...field("city")} />
        </label>
        <label>
          Postal code
          <input {...field("postal_code")} />
        </label>
      </div>
      <PlaceInputs
        countryName={`${prefix}country`}
        stateName={`${prefix}state`}
        country={values[`${prefix}country`]}
        state={values[`${prefix}state`]}
        countryLabel={<Needed>Country</Needed>}
        required={required}
      />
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
      <AddressFields values={values} recipient="person" />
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

// An organization's or factory's address with who receives deliveries there, in the card at the top of its page.
export function Address({ of, lines }: { of: { recipient_name: string | null; recipient_phone: string | null }; lines: string[] }) {
  if (!lines.length) return <p className="muted">None yet</p>;
  return (
    <div className="delivery-lines">
      {[of.recipient_name, ...lines, of.recipient_phone].filter(Boolean).map((line, i) => (
        <p key={i}>{line}</p>
      ))}
    </div>
  );
}
