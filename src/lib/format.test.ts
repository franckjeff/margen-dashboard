import { addressMessage, addressMissing, orderOrganizationName } from "./format";

describe("an order's organization name", () => {
  it("is the linked organization's, or the name kept when it was deleted", () => {
    expect(orderOrganizationName({ organization: { name: "Rowing Club" }, organization_name: null })).toBe("Rowing Club");
    expect(orderOrganizationName({ organization: null, organization_name: "Old Club" })).toBe("Old Club");
    expect(orderOrganizationName({ organization: null, organization_name: null })).toBeNull();
  });
});

describe("addressMissing", () => {
  const org = { recipient: "recipient_name", phone: "recipient_phone" };
  it("asks for nothing when there's no address", () => {
    expect(addressMissing({}, org)).toEqual([]);
  });
  it("asks for the recipient, phone, line 1, city and country once any part is there", () => {
    expect(addressMissing({ city: "Honolulu" }, org)).toEqual(["recipient", "phone", "address line 1", "country"]);
    expect(addressMissing({ recipient_name: "Kai", address_line1: "1 Beach Rd", city: "Honolulu", country: "US" }, org)).toEqual(["phone"]);
  });
  it("needs the person's phone for a contact's address", () => {
    expect(addressMissing({ address_line1: "1 Beach Rd", city: "Honolulu", country: "US" }, { recipient: null, phone: "phone" })).toEqual(["phone"]);
  });
  it("needs everything when the address is required", () => {
    expect(addressMissing({}, { prefix: "delivery_", recipient: "delivery_name", phone: "delivery_phone", required: true })).toHaveLength(5);
  });
  it("words the message", () => {
    expect(addressMessage(["phone"])).toBe("An address needs its phone: add it.");
    expect(addressMessage(["recipient", "phone"])).toBe("An address needs its recipient and phone: add them.");
  });
});
