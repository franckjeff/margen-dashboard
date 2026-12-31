import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { EVENT_COUNTRIES } from "../lib/places";
import { PlaceInputs } from "./PlaceInputs";

describe("the Country and State boxes", () => {
  it("lists the US states once United States is chosen, and a typed region otherwise", async () => {
    const user = userEvent.setup();
    render(<PlaceInputs countryName="country" stateName="state" />);
    const country = screen.getByRole("combobox", { name: "Country" });
    expect(screen.getByRole("textbox", { name: "State / region" })).toBeInTheDocument();
    await user.selectOptions(country, "United States");
    const state = screen.getByRole("combobox", { name: "State / region" });
    await user.selectOptions(state, "Hawaii");
    expect(state).toHaveValue("Hawaii");
    await user.selectOptions(country, "French Polynesia");
    expect(screen.getByRole("textbox", { name: "State / region" })).toHaveValue("");
  });

  it("shows an old saved value in full", () => {
    render(<PlaceInputs countryName="country" stateName="state" country="USA" state="HI" />);
    expect(screen.getByRole("combobox", { name: "Country" })).toHaveValue("United States");
    expect(screen.getByRole("combobox", { name: "State / region" })).toHaveValue("Hawaii");
  });

  it("keeps a country that isn't in the list", () => {
    render(<PlaceInputs countryName="country" stateName="state" country="Japan" state="Tokyo" />);
    expect(screen.getByRole("combobox", { name: "Country" })).toHaveValue("Japan");
    expect(screen.getByRole("textbox", { name: "State / region" })).toHaveValue("Tokyo");
  });

  it("offers New Zealand on events only, and Australia and Fiji everywhere", () => {
    const options = () => [...screen.getByRole("combobox", { name: "Country" }).querySelectorAll("option")].map((o) => o.textContent);
    const { unmount } = render(<PlaceInputs countryName="country" stateName="state" />);
    expect(options()).toEqual(expect.arrayContaining(["Australia", "Fiji"]));
    expect(options()).not.toContain("New Zealand");
    unmount();
    render(<PlaceInputs countryName="country" stateName="state" countries={EVENT_COUNTRIES} />);
    expect(options()).toEqual(expect.arrayContaining(["Fiji", "Australia", "New Zealand"]));
  });

  it("lists the countries A to Z, with a saved one that isn't in the list in its place", () => {
    render(<PlaceInputs countryName="country" stateName="state" country="Japan" countries={EVENT_COUNTRIES} />);
    const options = [...screen.getByRole("combobox", { name: "Country" }).querySelectorAll("option")].map((o) => o.textContent).slice(1);
    expect(options).toEqual(["Australia", "Brazil", "China", "Fiji", "France", "French Polynesia", "Hong Kong", "Japan", "New Zealand", "Portugal", "United States"]);
  });
});
