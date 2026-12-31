import { render, screen } from "@testing-library/react";
import { useState } from "react";
import { SIZES, sizesOf } from "../lib/constants";
import { SizeSelect } from "./ui";

function Picker({ sizes, start = "" }: { sizes: string[]; start?: string }) {
  const [size, setSize] = useState(start);
  return (
    <>
      <SizeSelect sizes={sizes} value={size} onChange={setSize} />
      <output>{size}</output>
    </>
  );
}

describe("sizesOf", () => {
  it("keeps a style's sizes in the master order, and gives every size when none are chosen", () => {
    expect(sizesOf(["XL", "2", "M"])).toEqual(["2", "M", "XL"]);
    expect(sizesOf(["S", "XS", "XXS", "14"])).toEqual(["14", "XXS", "XS", "S"]);
    expect(sizesOf([])).toEqual(SIZES);
    expect(sizesOf(null)).toEqual(SIZES);
  });
});

describe("SizeSelect", () => {
  it("lists only the sizes given", () => {
    render(<Picker sizes={["30", "32", "34", "36"]} />);
    const options = [...screen.getByRole("combobox", { name: "Size" }).querySelectorAll("option")].map((o) => o.textContent);
    expect(options).toEqual(["Size", "30", "32", "34", "36"]);
  });

  it("fills in a style's only size, with no list", () => {
    render(<Picker sizes={["One Size"]} />);
    expect(screen.queryByRole("combobox")).toBeNull();
    expect(screen.getByLabelText("Size")).toHaveTextContent("One Size");
    expect(screen.getByRole("status")).toHaveTextContent("One Size");
  });

  it("clears a size the new style doesn't come in", () => {
    render(<Picker sizes={["30", "32"]} start="M" />);
    expect(screen.getByRole("status")).toHaveTextContent("");
  });
});
