import type { Organization } from "../../data/queries";
import { contactChecks, type Check } from "../../lib/checks";

// What an organization needs: at least one contact, and a default contact with an email, who is told when the
// organization's orders ship. Shown as a warning sign in the Organizations list and as a checklist on its page.
export const organizationChecks = (org: Organization): Check[] => contactChecks(org.contacts, "when the organization's orders ship");
