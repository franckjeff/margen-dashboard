import type { Factory } from "../../data/queries";
import { contactChecks, type Check } from "../../lib/checks";

// What a factory needs: at least one contact, and a default contact with an email, who is told when an order is
// assigned to the factory and when MARGEN adds a note to one. Shown like an organization's: a warning sign in the
// Factories list and a checklist on its page.
export const factoryChecks = (factory: Factory): Check[] =>
  contactChecks(factory.contacts, "when an order is assigned to the factory");
