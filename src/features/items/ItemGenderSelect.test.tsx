import { fireEvent, render, screen, within } from "@testing-library/react";
import { useState } from "react";
import { ItemGenderSelect, type PickItem } from "./ItemGenderSelect";

const ITEMS: PickItem[] = [
  { id: "ss-m", gender: "men", catalogId: "ss", itemName: "Short Sleeve", style: "Racer Jerseys", stylePosition: 1 },
  { id: "ss-w", gender: "women", catalogId: "ss", itemName: "Short Sleeve", style: "Racer Jerseys", stylePosition: 1 },
  { id: "ls-m", gender: "men", catalogId: "ls", itemName: "Long Sleeve", style: "Racer Jerseys", stylePosition: 1 },
  { id: "hat", gender: "unisex", catalogId: "hat", itemName: "5 Panel Hat", style: "Hats", stylePosition: 2 },
  { id: "bs", gender: "men", catalogId: "bs", itemName: "Boardshorts", style: "Boardshorts", stylePosition: 3 },
];

function Picker({ items = ITEMS, onChange = () => {} }: { items?: PickItem[]; onChange?: (id: string) => void }) {
  const [value, setValue] = useState("");
  return (
    <ItemGenderSelect
      items={items}
      value={value}
      onChange={(id) => {
        setValue(id);
        onChange(id);
      }}
    />
  );
}

const styleSelect = () => screen.getByRole("combobox", { name: "Style" });
const itemSelect = () => screen.getByRole("combobox", { name: "Item" });
const optionsOf = (select: HTMLElement) =>
  within(select)
    .getAllByRole("option")
    .map((o) => o.textContent)
    .slice(1);

describe("Item picker", () => {
  it("lists the styles in their order, and asks for a style before an item", () => {
    render(<Picker />);
    expect(optionsOf(styleSelect())).toEqual(["Racer Jerseys", "Hats", "Boardshorts"]);
    expect(itemSelect()).toBeDisabled();
  });

  it("shows only the chosen style's items", () => {
    render(<Picker />);
    fireEvent.change(styleSelect(), { target: { value: "Racer Jerseys" } });
    expect(itemSelect()).toBeEnabled();
    expect(optionsOf(itemSelect())).toEqual(["Short Sleeve", "Long Sleeve"]);
    fireEvent.change(styleSelect(), { target: { value: "Hats" } });
    expect(optionsOf(itemSelect())).toEqual(["5 Panel Hat"]);
  });

  it("chooses a one-gender item straight away, and clears it when the style changes", () => {
    const onChange = vi.fn();
    render(<Picker onChange={onChange} />);
    fireEvent.change(styleSelect(), { target: { value: "Hats" } });
    fireEvent.change(itemSelect(), { target: { value: "hat" } });
    expect(onChange).toHaveBeenLastCalledWith("hat");
    fireEvent.change(styleSelect(), { target: { value: "Racer Jerseys" } });
    expect(onChange).toHaveBeenLastCalledWith("");
    expect(itemSelect()).toHaveValue("");
  });

  it("has no Style list for items without styles", () => {
    render(<Picker items={ITEMS.map((i) => ({ ...i, style: undefined, stylePosition: undefined }))} />);
    expect(screen.queryByRole("combobox", { name: "Style" })).not.toBeInTheDocument();
    expect(optionsOf(itemSelect())).toEqual(["Short Sleeve", "Long Sleeve", "5 Panel Hat", "Boardshorts"]);
  });
});
