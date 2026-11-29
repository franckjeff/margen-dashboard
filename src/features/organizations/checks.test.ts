import type { LinkedContact, Organization } from "../../data/queries";
import { failing } from "../../lib/checks";
import { organizationChecks } from "./checks";

const contact = (email: string | null, is_default = true) => ({ id: "c", first_name: "A", last_name: "B", email, city: null, country: null, is_default }) as LinkedContact;
const org = (contacts: LinkedContact[]) => ({ id: "org", name: "Club", state: null, country: null, created_at: "", contacts }) as Organization;
const missing = (o: Organization) => failing(organizationChecks(o)).map((c) => [c.label, c.needed]);

describe("organizationChecks", () => {
  it("needs a contact, and doesn't check an email until there is one", () => {
    expect(missing(org([]))).toEqual([["Contacts", true]]);
    expect(organizationChecks(org([])).map((c) => c.label)).not.toContain("Default contact email");
  });

  it("flags a default contact without an email, or no default contact, without blocking", () => {
    expect(missing(org([contact(null)]))).toEqual([["Default contact email", false]]);
    const noDefault = failing(organizationChecks(org([contact("a@b.co", false)])));
    expect(noDefault.map((c) => c.missing)).toEqual([expect.stringContaining("No default contact")]);
  });

  it("has nothing missing with a default contact who has an email", () => {
    expect(missing(org([contact("a@b.co")]))).toEqual([]);
  });
});
