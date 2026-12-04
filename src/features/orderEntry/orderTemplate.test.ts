import { linesFromSheet, linesFromWorkbook, mergeLines, namedLinesFromSheet, type EntryItem } from "./orderTemplate";

const items: EntryItem[] = [
  { id: "i1", item_code: "MEN-TANK", name: "Men's Tank" },
  { id: "i2", item_code: "JR-SS", name: "Junior Short Sleeve" },
];

describe("linesFromSheet", () => {
  it("reads quantities from the size grid, matching items by name or code", () => {
    const { lines, errors } = linesFromSheet(
      [
        ["Item", "S", "M", "XXL", "10"],
        ["men's tank", "2", "", "1", ""],
        ["JR-SS", "", "", "", "4"],
        ["Unused row", "", "", "", ""],
      ],
      items,
    );
    expect(errors).toEqual([]);
    expect(lines).toEqual([
      { item_id: "i1", size: "S", custom_name: null, quantity: 2 },
      { item_id: "i1", size: "2XL", custom_name: null, quantity: 1 },
      { item_id: "i2", size: "10", custom_name: null, quantity: 4 },
    ]);
  });

  it("finds the heading row below a title and lists problems by row", () => {
    const { lines, errors } = linesFromSheet(
      [
        ["MARGEN order"],
        ["Item", "M", "L"],
        ["Hat", "3", ""],
        ["Men's Tank", "two", "0"],
      ],
      items,
    );
    expect(lines).toEqual([]);
    expect(errors).toEqual(['Row 3: "Hat" isn\'t one of our items.', 'Row 4, size M: "two" isn\'t a whole number from 1 to 99999.']);
  });

  it("rejects a file that isn't the template, and an empty one", () => {
    expect(() => linesFromSheet([["Name", "Qty"]], items)).toThrow(/isn't the MARGEN order template/);
    expect(linesFromSheet([["Item", "M"], ["Men's Tank", ""]], items).errors).toEqual(["No quantities are filled in."]);
  });
});

describe("namedLinesFromSheet", () => {
  it("reads one line per name, and skips rows whose quantity is empty or 0", () => {
    const { lines, errors } = namedLinesFromSheet(
      [
        ["Item", "Size", "Custom name", "Quantity"],
        ["Men's Tank", "M", "  KEALOHA ", "1"],
        ["JR-SS", "xxl", "Ana", "2"],
        ["Men's Tank", "L", "BEA", ""],
        ["Men's Tank", "L", "LEI", "0"],
        ["", "", "", ""],
      ],
      items,
    );
    expect(errors).toEqual([]);
    expect(lines).toEqual([
      { item_id: "i1", size: "M", custom_name: "KEALOHA", quantity: 1 },
      { item_id: "i2", size: "2XL", custom_name: "Ana", quantity: 2 },
    ]);
  });

  it("lists rows it can't use", () => {
    const { lines, errors } = namedLinesFromSheet(
      [
        ["Item", "Size", "Custom name", "Quantity"],
        ["Hat", "M", "A", "1"],
        ["Men's Tank", "XXXXL", "B", "1"],
        ["Men's Tank", "M", "", "1"],
        ["Men's Tank", "M", "X".repeat(41), "1"],
        ["Men's Tank", "M", "C", "1.5"],
      ],
      items,
    );
    expect(lines).toEqual([]);
    expect(errors).toEqual([
      'Row 2: "Hat" isn\'t one of our items.',
      'Row 3: "XXXXL" isn\'t one of our sizes.',
      "Row 4: no custom name.",
      `Row 5: "${"X".repeat(41)}" is longer than 40 characters.`,
      'Row 6: "1.5" isn\'t a whole number from 1 to 99999.',
    ]);
  });
});

describe("linesFromWorkbook", () => {
  const grid = { name: "Order", rows: [["Item", "M"], ["Men's Tank", "3"]] };
  const names = { name: "Names", rows: [["Item", "Size", "Custom name", "Quantity"], ["Men's Tank", "M", "KEALOHA", "1"]] };

  it("reads both sheets of the template", () => {
    expect(linesFromWorkbook([grid, names], items)).toEqual({
      lines: [
        { item_id: "i1", size: "M", custom_name: null, quantity: 3 },
        { item_id: "i1", size: "M", custom_name: "KEALOHA", quantity: 1 },
      ],
      errors: [],
    });
  });

  it("is happy with names only, and says which sheet a problem is on", () => {
    const emptyGrid = { name: "Order", rows: [["Item", "M"], ["Men's Tank", ""]] };
    expect(linesFromWorkbook([emptyGrid, names], items).errors).toEqual([]);
    const badName = { name: "Names", rows: [["Item", "Size", "Custom name", "Quantity"], ["Hat", "M", "A", "1"]] };
    expect(linesFromWorkbook([grid, badName], items).errors).toEqual(['Names sheet, row 2: "Hat" isn\'t one of our items.']);
  });

  it("still reads a file with only the size grid, and rejects one with neither", () => {
    expect(linesFromWorkbook([grid], items).lines).toHaveLength(1);
    expect(() => linesFromWorkbook([{ name: "Sheet1", rows: [["Name", "Qty"]] }], items)).toThrow(/isn't the MARGEN order template/);
  });
});

describe("mergeLines", () => {
  it("adds up the same item, size and custom name, and keeps different names apart", () => {
    const m = (size: string, custom_name: string | null, quantity: number) => ({ item_id: "i1", size, custom_name, quantity });
    expect(mergeLines([m("M", null, 2), m("M", "ANA", 1)], [m("M", null, 3), m("L", null, 1), m("M", "ANA", 1), m("M", "BEA", 1)])).toEqual([
      m("M", null, 5),
      m("M", "ANA", 2),
      m("L", null, 1),
      m("M", "BEA", 1),
    ]);
  });
});
