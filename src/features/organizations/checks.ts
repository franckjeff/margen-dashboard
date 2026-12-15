import type { Organization, User } from "../../data/queries";
import { addressCheck, contactChecks, type Check } from "../../lib/checks";
import { fullName } from "../../lib/format";

// The address check passes when the orders have an address to ship to: one of its people's, when Orders ship to is set
// to them and they have an address, or else the organization's own.
function shipsToCheck(org: Organization): Check {
  const person = org.ship_to_contact_id ? org.contacts.find((c) => c.id === org.ship_to_contact_id) : undefined;
  if (!person) return addressCheck(org, "Organization details", "so it can be chosen as an order's delivery address");
  return {
    label: "Address",
    ok: Boolean(person.address_line1 && person.city),
    needed: false,
    missing: `No address - Orders ship to ${fullName(person)}, who has no address yet. Add theirs, or choose another under Orders ship to.`,
  };
}

// What an organization needs, said like a factory's (features/factories/checks.ts): someone there, who gets its
// emails (told when its orders ship); and, worth adding but not needed, someone who can sign in, to submit orders and
// follow them (some clubs order through MARGEN instead). Shown as a warning sign in the Organizations list and as a
// checklist on its page. The sign-in check is left out until the users have loaded (`users` undefined).
export const organizationChecks = (org: Organization, users?: Pick<User, "role" | "organization_id" | "contact_id" | "disabled_at">[]): Check[] => [
  ...contactChecks(org.contacts, "when the organization's orders ship").map((c) =>
    c.label === "Contacts"
      ? { ...c, label: "People", missing: "Nobody yet - Add the person you deal with there, under People." }
      : c.label === "Default contact email"
        ? { ...c, label: "Who gets the emails", missing: c.missing.replace("Make one the default under Contacts", "Choose one under People, with Edit") }
        : c,
  ),
  shipsToCheck(org),
  ...(users && org.contacts.length > 0
    ? [
        {
          label: "Sign-in",
          // Set to it, or through their person (a club user belongs to every organization their person is with).
          ok: users.some((u) => u.role === "club" && !u.disabled_at && (u.organization_id === org.id || org.contacts.some((c) => c.id === u.contact_id))),
          needed: false,
          missing: "Nobody can sign in - Use Let them sign in next to a person under People, so the club can submit and follow its orders.",
        },
      ]
    : []),
];
