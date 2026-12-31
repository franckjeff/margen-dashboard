import { COUNTRIES, US_STATE_NAMES, normalizeCountry, normalizeUsState } from "./places";

describe("countries and states in full", () => {
  it("offers the countries and every US state", () => {
    expect(COUNTRIES).toEqual(["Australia", "Brazil", "China", "Fiji", "France", "French Polynesia", "Hong Kong", "Portugal", "United States"]);
    expect(US_STATE_NAMES).toHaveLength(51);
    expect(US_STATE_NAMES).toContain("Hawaii");
  });

  it("writes countries and US states in full, and keeps anything else as typed", () => {
    expect(normalizeCountry(" USA ")).toBe("United States");
    expect(normalizeCountry("u.s.")).toBe("United States");
    expect(normalizeCountry("france")).toBe("France");
    expect(normalizeCountry("FIJI")).toBe("Fiji");
    expect(normalizeCountry("fj")).toBe("Fiji");
    expect(normalizeCountry("AUSTRALIA")).toBe("Australia");
    expect(normalizeCountry("Brasil")).toBe("Brazil");
    expect(normalizeCountry("PORTUGAL")).toBe("Portugal");
    expect(normalizeCountry("Japan")).toBe("Japan");
    expect(normalizeUsState("HI")).toBe("Hawaii");
    expect(normalizeUsState("hawaii")).toBe("Hawaii");
    expect(normalizeUsState("Oahu")).toBe("Oahu");
  });
});
