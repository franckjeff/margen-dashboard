import type { Tables } from "../../lib/database.types";
import { ADDRESS_FIELDS } from "../../lib/constants";
import { orNull } from "../../lib/forms";

type AddressField = (typeof ADDRESS_FIELDS)[number];

// A contact's phone (and whether it's on WhatsApp) and address.
export type ContactDetails = Pick<Tables<"contacts">, "phone" | "whatsapp" | AddressField>;


// The saved row from a submitted form. The billing address isn't asked for any more, so it's left as it is.
export function contactDetailsRow(v: Record<string, string>): Pick<ContactDetails, "phone" | "whatsapp" | AddressField> {
  return {
    phone: orNull(v.phone),
    whatsapp: v.whatsapp === "on",
    ...(Object.fromEntries(ADDRESS_FIELDS.map((f) => [f, orNull(v[f])])) as Record<AddressField, string | null>),
  };
}
