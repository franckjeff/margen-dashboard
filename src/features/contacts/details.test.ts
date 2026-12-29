import { describe, expect, it } from "vitest";
import { contactDetailsRow } from "./details";

const address = { address_line1: "1 Rue Haute", address_line2: "", city: "Lyon", state: "", postal_code: "69001", country: "France" };

describe("contactDetailsRow", () => {
  it("keeps the phone, WhatsApp and address, with empty fields as null", () => {
    const row = contactDetailsRow({ phone: "+33 6 12 34 56 78", whatsapp: "on", ...address });
    expect(row.phone).toBe("+33 6 12 34 56 78");
    expect(row.whatsapp).toBe(true);
    expect(row.address_line2).toBeNull();
    expect(row.city).toBe("Lyon");
  });

  it("saves an empty phone as none, not on WhatsApp", () => {
    const row = contactDetailsRow({ phone: "", ...address });
    expect(row.phone).toBeNull();
    expect(row.whatsapp).toBe(false);
  });
});
