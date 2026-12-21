import { render, screen } from "@testing-library/react";
import { HomeFlag, ageOn, homeOf } from "./athleteFields";

describe("An athlete's age", () => {
  const on = (day: string) => new Date(`${day}T12:00:00`);

  it("counts whole years, going up on the birthday", () => {
    expect(ageOn("1995-05-27", on("2026-05-26"))).toBe(30);
    expect(ageOn("1995-05-27", on("2026-05-27"))).toBe(31);
    expect(ageOn("1995-05-27", on("2026-11-30"))).toBe(31);
  });

  it("is empty without a date of birth", () => {
    expect(ageOn(null)).toBeNull();
  });
});

describe("An athlete's flag", () => {
  it("is Hawaii's for an athlete from Hawaii", () => {
    expect(homeOf({ state: "Hawaii", country: "United States" })).toBe("hawaii");
    expect(homeOf({ state: "Hawaiʻi", country: null })).toBe("hawaii");
  });

  it("is Tahiti's for an athlete from Tahiti or French Polynesia", () => {
    expect(homeOf({ state: "Tahiti", country: "French Polynesia" })).toBe("tahiti");
    expect(homeOf({ state: null, country: "French Polynesia" })).toBe("tahiti");
  });

  it("is the United States' for other Americans", () => {
    expect(homeOf({ state: "California", country: "United States" })).toBe("usa");
    expect(homeOf({ state: null, country: "USA" })).toBe("usa");
  });

  it("is Fiji's for an athlete from Fiji", () => {
    expect(homeOf({ state: null, country: "Fiji" })).toBe("fiji");
    expect(homeOf({ state: "Suva", country: "FIJI" })).toBe("fiji");
    render(<HomeFlag athlete={{ state: null, country: "Fiji" }} />);
    expect(screen.getByRole("img", { name: "Fiji flag" })).toBeInTheDocument();
  });

  it("is left out for anyone else, keeping the space so names line up", () => {
    expect(homeOf({ state: null, country: "Australia" })).toBeNull();
    const { container } = render(<HomeFlag athlete={{ state: null, country: "France" }} />);
    expect(container.querySelector(".home-flag")).toBeEmptyDOMElement();
  });

  it("shows the flag with its name", () => {
    render(<HomeFlag athlete={{ state: "Hawaii", country: "United States" }} />);
    expect(screen.getByRole("img", { name: "Hawaii flag" })).toBeInTheDocument();
  });
});
