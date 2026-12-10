import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { SearchSelect, matchOptions, organizationOptions } from "./SearchSelect";

const orgs = organizationOptions([
  { id: "1", name: "Outrigger Canoe Club", state: "HI", country: "USA" },
  { id: "2", name: "Lanakila", state: "HI", country: "USA" },
  { id: "3", name: "Club de Montréal", state: null, country: "Canada" },
  { id: "4", name: "Hui Lanakila Outrigger", state: null, country: null },
]);

describe("matchOptions", () => {
  it("finds every word typed, in any order, without caring about case or accents", () => {
    expect(matchOptions(orgs, "montreal").map((o) => o.value)).toEqual(["3"]);
    expect(matchOptions(orgs, "club outrigger").map((o) => o.value)).toEqual(["1"]);
    expect(matchOptions(orgs, "canada").map((o) => o.value)).toEqual(["3"]);
  });
  it("puts names starting with the text first", () => {
    expect(matchOptions(orgs, "lanakila").map((o) => o.value)).toEqual(["2", "4"]);
  });
});

function Form() {
  return (
    <form data-testid="form">
      <SearchSelect name="organization_id" label="Organization" options={orgs} emptyLabel="No organization" />
    </form>
  );
}
const value = () => new FormData(screen.getByTestId("form") as HTMLFormElement).get("organization_id");

describe("SearchSelect", () => {
  it("filters as you type and picks with Enter, without sending the form", () => {
    render(<Form />);
    const box = screen.getByRole("combobox", { name: "Organization" });
    fireEvent.focus(box);
    fireEvent.change(box, { target: { value: "lana" } });
    expect(screen.getAllByRole("option").map((o) => o.textContent)).toEqual(["LanakilaHI, USA", "Hui Lanakila Outrigger"]);
    const enter = fireEvent.keyDown(box, { key: "Enter" });
    expect(enter).toBe(false); // default prevented: the form isn't sent
    expect(value()).toBe("2");
    expect(box).toHaveValue("Lanakila");
    expect(screen.queryByRole("listbox")).toBeNull();
  });
  it("can go back to no organization, and leaving keeps the last choice", () => {
    render(<Form />);
    const box = screen.getByRole("combobox", { name: "Organization" });
    fireEvent.focus(box);
    fireEvent.click(screen.getByRole("option", { name: /Outrigger Canoe Club/ }));
    expect(value()).toBe("1");
    fireEvent.focus(box);
    fireEvent.change(box, { target: { value: "zzz" } });
    expect(screen.getByText('No match for "zzz".')).toBeTruthy();
    fireEvent.blur(box);
    expect(value()).toBe("1");
    expect(box).toHaveValue("Outrigger Canoe Club");
    fireEvent.focus(box);
    fireEvent.click(screen.getByRole("option", { name: "No organization" }));
    expect(value()).toBe("");
  });
});
