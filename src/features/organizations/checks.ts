import type { Organization, User } from "../../data/queries";
import { addressCheck, contactChecks, type Check } from "../../lib/checks";

// What an organization needs, said like a factory's (features/factories/checks.ts): someone there, who gets its
// emails (told when its orders ship); and, worth adding but not needed, someone who can sign in, to submit orders and
// follow them (some clubs order through MARGEN instead). Shown as a warning sign in the Organizations list and as a
// checklist on its page. The sign-in check is left out until the users have loaded (`users` undefined).
export const organizationChecks = (org: Organization, users?: Pick<User, "role" | "organization_id" | "disabled_at">[]): Check[] => [
  ...contactChecks(org.contacts, "when the organization's orders ship").map((c) =>
    c.label === "Contacts"
      ? { ...c, label: "People", missing: "Nobody yet - Add the person you deal with there, under People." }
      : c.label === "Default contact email"
        ? { ...c, label: "Who gets the emails", missing: c.missing.replace("Make one the default under Contacts", "Choose one under People, with Edit") }
        : c,
  ),
  addressCheck(org, "Organization details", "so it can be chosen as an order's delivery address"),
  ...(users && org.contacts.length > 0
    ? [
        {
          label: "Sign-in",
          ok: users.some((u) => u.role === "club" && u.organization_id === org.id && !u.disabled_at),
          needed: false,
          missing: "Nobody can sign in - Use Let them sign in next to a person under People, so the club can submit and follow its orders.",
        },
      ]
    : []),
];
