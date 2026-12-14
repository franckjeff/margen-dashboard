import type { LinkedContact, Organization } from "../../data/queries";
import { failing } from "../../lib/checks";
import { organizationChecks } from "./checks";

const contact = (email: string | null, is_default = true) => ({ id: "c", first_name: "A", last_name: "B", email, city: null, country: null, is_default }) as LinkedContact;
const org = (contacts: LinkedContact[], address = true) =>
  ({ id: "org", name: "Club", state: null, country: null, created_at: "", contacts, address_line1: address ? "1 Beach Rd" : null, city: address ? "Kona" : null }) as Organization;
const clubUser = (organization_id: string, disabled_at: string | null = null) => ({ role: "club", organization_id, disabled_at }) as never;
const missing = (o: Organization, users?: never[]) => failing(organizationChecks(o, users)).map((c) => [c.label, c.needed]);

describe("organizationChecks", () => {
  it("needs someone there, and doesn't check an email or a sign-in until there is", () => {
    expect(missing(org([]), [])).toEqual([["People", true]]);
    expect(organizationChecks(org([]), []).map((c) => c.label)).not.toContain("Who gets the emails");
  });

  it("needs someone who gets the emails, with an email", () => {
    expect(missing(org([contact(null)]), [clubUser("org")])).toEqual([["Who gets the emails", true]]);
    const noDefault = failing(organizationChecks(org([contact("a@b.co", false)]), [clubUser("org")]));
    expect(noDefault.map((c) => c.missing)).toEqual([expect.stringContaining("Choose one under People")]);
  });

  it("suggests, without needing, someone who can sign in", () => {
    expect(missing(org([contact("a@b.co")]), [clubUser("other"), clubUser("org", "2026-12-01")])).toEqual([["Sign-in", false]]);
    expect(missing(org([contact("a@b.co")]), [clubUser("org")])).toEqual([]);
  });

  it("leaves the sign-in check out until the users have loaded", () => {
    expect(organizationChecks(org([contact("a@b.co")])).map((c) => c.label)).not.toContain("Sign-in");
  });

  it("suggests, without needing, an address", () => {
    expect(missing(org([contact("a@b.co")], false), [clubUser("org")])).toEqual([["Address", false]]);
  });
});
