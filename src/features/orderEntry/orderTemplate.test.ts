import { linesFromSheet, linesFromWorkbook, mergeLines, namedLinesFromSheet, sheetNameOf, templateSheets, type EntryItem } from "./orderTemplate";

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
        ["Men's Tank", "5XL", "B", "1"],
        ["Men's Tank", "M", "", "1"],
        ["Men's Tank", "M", "X".repeat(41), "1"],
        ["Men's Tank", "M", "C", "1.5"],
      ],
      items,
    );
    expect(lines).toEqual([]);
    expect(errors).toEqual([
      'Row 2: "Hat" isn\'t one of our items.',
      'Row 3: "5XL" isn\'t one of our sizes.',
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
      addon_ids: null,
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

describe("a sheet per style", () => {
  const styles = [
    { id: "jerseys", name: "Racer Jerseys" },
    { id: "hats", name: "Hats" },
  ];
  const styled = [...items, { id: "i3", item_code: "CAP", name: "Cap" }];
  const styleOf = (i: EntryItem) => ({ i1: "jerseys", i2: "jerseys", i3: "hats" })[i.id as "i1"] ?? null;
  const addons = [
    { id: "a1", style_id: "jerseys", label: "Hi-Vis", charge: "piece" },
    { id: "a2", style_id: "jerseys", label: "Name print", charge: "named" },
    { id: "a3", style_id: "hats", label: "Rubber patch", charge: "piece" },
  ];

  it("makes a sheet per style with its items and add-ons, then Names", () => {
    const sheets = templateSheets(styled, styleOf, styles, addons);
    expect(sheets.map((s) => s.name)).toEqual(["Racer Jerseys", "Hats", "Names"]);
    expect(sheets[0].rows.map((r) => r[0])).toEqual([
      "Men's Tank",
      "Junior Short Sleeve",
      undefined,
      "Add-ons",
      "Hi-Vis",
      "Name print: added to every piece with a custom name (Names sheet)",
    ]);
    expect(sheets[1].rows.map((r) => r[0])).toEqual(["Cap", undefined, "Add-ons", "Rubber patch"]);
  });

  it("puts items without a style on Other items, and skips styles without items", () => {
    const sheets = templateSheets([...styled, { id: "i4", item_code: "X", name: "Sticker" }], styleOf, [...styles, { id: "empty", name: "Polos" }], []);
    expect(sheets.map((s) => s.name)).toEqual(["Racer Jerseys", "Hats", "Other items", "Names"]);
  });

  it("names sheets as Excel allows", () => {
    expect(sheetNameOf("Tops / Bottoms: 2027 [new] collection for the club")).toBe("Tops Bottoms 2027 new collectio");
    expect(sheetNameOf("Names")).toBe("Names items");
  });

  it("reads every style sheet's quantities and the add-ons marked yes", () => {
    const sheets = [
      { name: "Racer Jerseys", rows: [["Item", "M", "L"], ["Men's Tank", "2", ""], ["", "", ""], ["Add-ons", "Add it? (yes)"], ["Hi-Vis", "yes"], ["Name print: added…", ""]] },
      { name: "Hats", rows: [["Item", "M"], ["Cap", "5"], [], ["Add-ons", "Add it? (yes)"], ["Rubber patch", "no"]] },
      { name: "Names", rows: [["Item", "Size", "Quantity", "Custom name"]] },
    ];
    expect(linesFromWorkbook(sheets, styled, styles, addons)).toEqual({
      lines: [
        { item_id: "i1", size: "M", custom_name: null, quantity: 2 },
        { item_id: "i3", size: "M", custom_name: null, quantity: 5 },
      ],
      errors: [],
      addon_ids: ["a1"],
    });
  });

  it("lists an unknown add-on by sheet and row, and leaves the add-ons alone for an older template", () => {
    const sheets = [{ name: "Hats", rows: [["Item", "M"], ["Cap", "5"], ["Add-ons", ""], ["Glitter", "x"]] }];
    expect(linesFromWorkbook(sheets, styled, styles, addons).errors).toEqual(['Hats sheet, row 4: "Glitter" isn\'t one of the add-ons.']);
    expect(linesFromWorkbook([{ name: "Order", rows: [["Item", "M"], ["Cap", "5"]] }], styled, styles, addons).addon_ids).toBeNull();
  });

  it("labels problems with their sheet when there are several", () => {
    const sheets = [
      { name: "Racer Jerseys", rows: [["Item", "M"], ["Men's Tank", "two"]] },
      { name: "Hats", rows: [["Item", "M"], ["Cap", "1"]] },
    ];
    expect(linesFromWorkbook(sheets, styled, styles, addons).errors).toEqual(['Racer Jerseys sheet, row 2, size M: "two" isn\'t a whole number from 1 to 99999.']);
  });
});

describe("sizes per style", () => {
  const styled: EntryItem[] = [
    { id: "cap", item_code: "CAP", name: "Cap", style_name: "Hats", style_sizes: ["One Size"] },
    { id: "polo", item_code: "POLO", name: "Polo", style_name: "Polo Shirts", style_sizes: ["XS", "S", "M", "L", "XL", "2XL", "3XL", "4XL"] },
  ];

  it("gives each style's sheet only its own size columns", () => {
    const sheets = templateSheets(
      styled,
      (i) => (i.id === "cap" ? "hats" : "polos"),
      [
        { id: "hats", name: "Hats", sizes: ["One Size"] },
        { id: "polos", name: "Polo Shirts", sizes: ["XS", "S", "M", "L", "XL", "2XL", "3XL", "4XL"] },
      ],
      [],
    );
    expect(sheets[0].columns.map(([c]) => c)).toEqual(["Item", "One Size"]);
    expect(sheets[0].rows).toEqual([["Cap", null]]);
    expect(sheets[1].columns.map(([c]) => c)).toEqual(["Item", "XS", "S", "M", "L", "XL", "2XL", "3XL", "4XL"]);
  });

  it("refuses a size the item's style doesn't come in, and reads XXXXL and OS", () => {
    const { lines, errors } = linesFromSheet(
      [
        ["Item", "XS", "XXXXL", "OS"],
        ["Cap", "2", "", "5"],
        ["Polo", "", "3", ""],
      ],
      styled,
    );
    expect(lines).toEqual([
      { item_id: "cap", size: "One Size", custom_name: null, quantity: 5 },
      { item_id: "polo", size: "4XL", custom_name: null, quantity: 3 },
    ]);
    expect(errors).toEqual(["Row 2: Cap doesn't come in size XS: Hats come in One Size."]);
  });

  it("fills in a one-size item's size on the Names sheet", () => {
    const { lines, errors } = namedLinesFromSheet(
      [
        ["Item", "Size", "Custom name", "Quantity"],
        ["Cap", "", "KAI", "2"],
        ["Polo", "", "LEI", "1"],
      ],
      styled,
    );
    expect(lines).toEqual([{ item_id: "cap", size: "One Size", custom_name: "KAI", quantity: 2 }]);
    expect(errors).toEqual(["Row 3: no size."]);
  });
});

describe("custom names per style", () => {
  it("refuses a name on the Names sheet for an item whose style has no name print", () => {
    const named: EntryItem[] = [
      { id: "cap", item_code: "CAP", name: "Cap", style_name: "Hats", style_sizes: ["One Size"], takes_names: false },
      { id: "tank", item_code: "TANK", name: "Tank", style_name: "Racer Jerseys", takes_names: true },
    ];
    const { lines, errors } = namedLinesFromSheet(
      [
        ["Item", "Size", "Custom name", "Quantity"],
        ["Cap", "", "KAI", "1"],
        ["Tank", "M", "LEI", "1"],
      ],
      named,
    );
    expect(lines).toEqual([{ item_id: "tank", size: "M", custom_name: "LEI", quantity: 1 }]);
    expect(errors).toEqual(["Row 2: Cap can't have a custom name: Hats have no name print."]);
  });
});
