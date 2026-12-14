import type { Factory, User } from "../../data/queries";
import { addressCheck, contactChecks, type Check } from "../../lib/checks";

// What a factory needs: at least one contact, and a default contact with an email, who is told when an order is
// assigned to the factory and when MARGEN adds a note to one; and a user account, so someone there can sign in and see
// its orders. Shown like an organization's: a warning sign in the Factories list and a checklist on its page. The
// account check is left out until the users have loaded (`users` undefined), so it never shows by mistake.
export const factoryChecks = (factory: Factory, users?: Pick<User, "role" | "factory_id" | "disabled_at">[]): Check[] => [
  // A factory's contacts are its People, so the checks say so.
  ...contactChecks(factory.contacts, "when an order is assigned to the factory").map((c) =>
    c.label === "Contacts"
      ? { ...c, label: "People", missing: "Nobody yet - Add the person you deal with there, under People." }
      : c.label === "Default contact email"
        ? { ...c, label: "Who gets the emails", missing: c.missing.replace("Make one the default under Contacts", "Choose one under People, with Edit") }
        : c,
  ),
  addressCheck(factory, "Factory details", "to send it samples, artwork or paperwork"),
  ...(users
    ? [
        {
          label: "Sign-in",
          ok: users.some((u) => u.role === "factory" && u.factory_id === factory.id && !u.disabled_at),
          needed: true,
          missing: "Nobody can sign in - Use Let them sign in next to a person under People, so the factory can see its orders.",
        },
      ]
    : []),
];
