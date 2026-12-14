import type { Factory } from "../../data/queries";
import { failing } from "../../lib/checks";
import { factoryChecks } from "./checks";

const factory = (contacts: { email: string | null; is_default: boolean }[], address = true) =>
  ({ id: "f1", contacts, address_line1: address ? "1 Road" : null, city: address ? "Shenzhen" : null }) as unknown as Factory;
const user = (role: string, factory_id: string | null, disabled_at: string | null = null) => ({ role, factory_id, disabled_at }) as never;
const missing = (f: Factory, users?: never[]) => failing(factoryChecks(f, users)).map((c) => c.label);

describe("factoryChecks", () => {
  it("asks for a contact and a user account", () => {
    expect(missing(factory([]), [])).toEqual(["People", "Sign-in"]);
  });

  it("is happy with a default contact with an email and an active factory user", () => {
    expect(missing(factory([{ email: "a@b.co", is_default: true }]), [user("factory", "f1")])).toEqual([]);
  });

  it("doesn't count another factory's user, a disabled one, or another kind of account", () => {
    const ok = factory([{ email: "a@b.co", is_default: true }]);
    expect(missing(ok, [user("factory", "f2"), user("factory", "f1", "2026-12-01"), user("admin", null)])).toEqual(["Sign-in"]);
  });

  it("leaves the user check out until the users have loaded", () => {
    expect(factoryChecks(factory([]), undefined).map((c) => c.label)).toEqual(["People", "Address"]);
  });

  it("suggests, without needing, an address", () => {
    expect(failing(factoryChecks(factory([{ email: "a@b.co", is_default: true }], false), [user("factory", "f1")])).map((c) => [c.label, c.needed])).toEqual([["Address", false]]);
  });
});
