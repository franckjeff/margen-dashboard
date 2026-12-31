import { readSheets } from "../../lib/spreadsheet";
import { type Picture, type StyledSheet, styledWorkbook, workbookParts } from "../../lib/styledWorkbook";
import { brandedTemplate, oneSizeBlocks, sizedBlocks, type TemplateItem } from "./brandedTemplate";
import { linesFromWorkbook, namesInCell, type EntryItem } from "./orderTemplate";
import { drawnPart } from "./templatePictures";

const ADULT = ["XS", "S", "M", "L", "XL", "2XL", "3XL", "4XL"];
const KIDS = ["2", "4", "6", "8", "10", "12", "14"];
const styles = [
  { id: "racer", name: "Racer Jerseys", sizes: [...KIDS, ...ADULT] },
  { id: "hats", name: "Hats", sizes: ["One Size"] },
  { id: "jackets", name: "Jackets", sizes: ADULT },
  { id: "empty", name: "Towels", sizes: ["One Size"] },
];
const addons = [
  { id: "hivis", style_id: "racer", label: "Hi-Vis", charge: "piece" },
  { id: "names", style_id: "racer", label: "Name print", charge: "named" },
  { id: "side", style_id: "hats", label: "Side logo", charge: "piece" },
];
const item = (style_id: string, position: number, item_name: string, gender = "unisex", image_id: string | null = null): TemplateItem => ({
  id: `${style_id}-${position}-${gender}`,
  item_code: `${item_name.slice(0, 3).toUpperCase()}${position}-${gender}`,
  name: gender === "unisex" ? item_name : `${item_name} · ${gender[0].toUpperCase()}${gender.slice(1)}`,
  item_name,
  gender,
  catalog_item_id: `${style_id}-${position}`,
  style_id,
  position,
  image_id,
});
const items = [
  item("racer", 2, "Tank", "men", "pic1"),
  item("racer", 1, "Racerback", "women"),
  item("racer", 3, "Hoodie", "men"),
  item("racer", 3, "Hoodie", "women"),
  item("racer", 3, "Hoodie", "junior"),
  item("hats", 1, "RIDGE - Rubber Front Logo"),
  item("hats", 2, "RIDGE - Embroidery Front Logo"),
  item("hats", 3, "SKIBRO - Embroidery Front Logo"),
  item("hats", 4, "Beanie (Front logo included)"),
  item("jackets", 1, "DRIFT Jacket", "men"),
  item("jackets", 1, "DRIFT Jacket", "women"),
  item("jackets", 2, "HAVEN Parka"),
];
// The items as the app checks a file against them.
const known: EntryItem[] = items.map((i) => {
  const style = styles.find((s) => s.id === i.style_id)!;
  return { id: i.id, item_code: i.item_code, name: i.name, style_name: style.name, style_sizes: style.sizes, takes_names: style.id === "racer" };
});
const make = (pictures: { items: Record<string, Picture> } = { items: {} }) => brandedTemplate(items, styles, addons, pictures);

// The row and column of an item's quantity in a size, found as a person would: under its heading.
function place(sheet: StyledSheet, id: string, size: string | number) {
  for (const [row, cells] of sheet.cells) {
    for (const [column, cell] of cells) {
      if (!String(cell.value ?? "").startsWith(`${id} `)) continue;
      for (let r = row + 1; r <= sheet.lastRow; r++) if (sheet.cells.get(r)?.get(1)?.value === size) return { row: r, column };
    }
  }
  throw new Error(`No ${id} in ${size}`);
}
const fill = (sheet: StyledSheet, id: string, size: string | number, value: string | number, names?: string) => {
  const at = place(sheet, id, size);
  sheet.put(at.row, at.column, { value });
  if (names) sheet.put(at.row, at.column + 1, { value: names });
};
const read = async (sheets: StyledSheet[], against = known) => {
  const file = new File([await styledWorkbook(sheets)], "order.xlsx");
  return linesFromWorkbook(await readSheets(file), against, styles, addons);
};

describe("the blocks of a style", () => {
  it("makes one per gender, with kids' sizes for Junior only", () => {
    const blocks = sizedBlocks(items.filter((i) => i.style_id === "racer"), styles[0].sizes);
    expect(blocks.map((b) => [b.title, b.columns.map((c) => c.label), b.sizes[0], b.sizes.length])).toEqual([
      ["Men", ["Tank", "Hoodie"], "XS", 8],
      ["Women", ["Racerback", "Hoodie"], "XS", 8],
      ["Junior", ["Hoodie"], "2", 7],
    ]);
  });

  it("makes one per item when there are fewer items than genders", () => {
    expect(sizedBlocks(items.filter((i) => i.style_id === "jackets"), ADULT).map((b) => [b.title, b.columns.map((c) => c.label)])).toEqual([
      ["DRIFT Jacket", ["Men", "Women"]],
      ["HAVEN Parka", ["Unisex"]],
    ]);
  });

  it("groups one-size items by how their names end", () => {
    expect(oneSizeBlocks(items.filter((i) => i.style_id === "hats"), "Hats", ["One Size"]).map((b) => [b.title, b.columns.map((c) => c.label)])).toEqual([
      ["Rubber Front Logo", ["RIDGE"]],
      ["Embroidery Front Logo", ["RIDGE", "SKIBRO"]],
      ["Beanie", ["Beanie (Front logo included)"]],
    ]);
  });
});

describe("the order template", () => {
  it("has a Start here sheet, then one per style with items", () => {
    expect(make().map((s) => s.name)).toEqual(["Start here", "Racer Jerseys", "Hats", "Jackets"]);
    const other = brandedTemplate([...items, { ...item("x", 1, "Sticker"), style_id: null }], styles, addons, { items: {} });
    expect(other.at(-1)!.name).toBe("Other items");
  });

  it("reads back what was filled in: quantities, names and add-ons", async () => {
    const sheets = make();
    const [, racer, hats, jackets] = sheets;
    fill(racer, "racer-2-men", "M", 3, "KAMAKA (2)\nWEZA");
    fill(racer, "racer-3-women", "XL", 5);
    fill(racer, "racer-3-junior", 10, 2, "KAI (1), (1 no name)");
    fill(hats, "hats-2-unisex", "Quantity", 50);
    fill(hats, "hats-4-unisex", "Quantity", 60);
    fill(jackets, "jackets-1-women", "S", 4);
    racer.put(racer.lastRow, 2, { value: "Yes" });
    hats.put(hats.lastRow, 2, { value: "No" });
    expect(await read(sheets)).toEqual({
      lines: [
        { item_id: "racer-2-men", size: "M", custom_name: "KAMAKA", quantity: 2 },
        { item_id: "racer-2-men", size: "M", custom_name: "WEZA", quantity: 1 },
        { item_id: "racer-3-women", size: "XL", custom_name: null, quantity: 5 },
        { item_id: "racer-3-junior", size: "10", custom_name: "KAI", quantity: 1 },
        { item_id: "racer-3-junior", size: "10", custom_name: null, quantity: 1 },
        { item_id: "hats-2-unisex", size: "One Size", custom_name: null, quantity: 50 },
        { item_id: "hats-4-unisex", size: "One Size", custom_name: null, quantity: 60 },
        { item_id: "jackets-1-women", size: "S", custom_name: null, quantity: 4 },
      ],
      errors: [],
      addon_ids: ["hivis"],
    });
  });

  it("says nothing is filled in when it's sent back empty: the example doesn't count", async () => {
    expect(await read(make())).toEqual({ lines: [], errors: ["No quantities are filled in."], addon_ids: [] });
  });

  it("names the cell to fix", async () => {
    const sheets = make();
    const [, racer, hats] = sheets;
    fill(racer, "racer-2-men", "M", 3, "KAMAKA (2)");
    fill(racer, "racer-2-men", "L", 1, "A, B");
    fill(racer, "racer-3-men", "S", "two");
    fill(racer, "racer-3-men", "M", "", "LEI");
    fill(hats, "hats-1-unisex", "Quantity", 1.5);
    const { lines, errors } = await read(sheets);
    expect(lines).toEqual([]);
    expect(errors.map((e) => e.replace(/cell [A-Z]+\d+/, "cell"))).toEqual([
      'Racer Jerseys sheet, cell: "two" isn\'t a whole number from 1 to 99999.',
      "Racer Jerseys sheet, cell: the names add up to 2, but the quantity is 3. Add (1 no name) if the others have no name.",
      "Racer Jerseys sheet, cell: there are names beside it, but no quantity.",
      "Racer Jerseys sheet, cell: the names add up to 2, but the quantity is 1.",
      'Hats sheet, cell: "1.5" isn\'t a whole number from 1 to 99999.',
    ]);
    const { row, column } = place(racer, "racer-2-men", "M");
    expect(errors[1]).toContain(`cell ${String.fromCharCode(65 + column)}${row}:`);
  });

  it("still reads a renamed item, one made again with its code, and says when one is gone", async () => {
    const sheets = make();
    fill(sheets[1], "racer-2-men", "M", 1);
    fill(sheets[2], "hats-3-unisex", "Quantity", 2);
    fill(sheets[3], "jackets-2-unisex", "M", 3);
    const now = known.flatMap((i) => {
      if (i.id === "racer-2-men") return [{ ...i, name: "Singlet · Men" }];
      if (i.id === "hats-3-unisex") return [{ ...i, id: "new-id" }];
      return i.id === "jackets-2-unisex" ? [] : [i];
    });
    const { lines, errors } = await read(sheets, now);
    expect(lines.map((l) => [l.item_id, l.quantity])).toEqual([["racer-2-men", 1], ["new-id", 2]]);
    expect(errors).toEqual([expect.stringMatching(/^Jackets sheet, cell B\d+: "Unisex" is no longer one of our items\. Download the template again\.$/)]);
  });

  it("puts each picture in the file once, and works without any", () => {
    const picture: Picture = { key: "pic1", type: "png", data: new Uint8Array([1]), width: 10, height: 20 };
    const parts = workbookParts(make({ items: { pic1: picture } }));
    expect([...parts.keys()].filter((p) => p.startsWith("xl/media/"))).toEqual(["xl/media/image1.png"]);
    expect([...workbookParts(make()).keys()].some((p) => p.includes("drawing"))).toBe(false);
  });

  it("keeps an item's name with & and < readable", () => {
    const parts = workbookParts(brandedTemplate([item("jackets", 1, "A & B <new>")], styles, [], { items: {} }));
    expect(parts.get("xl/worksheets/sheet2.xml")).toContain("A &amp; B &lt;new&gt;");
  });
});

describe("namesInCell", () => {
  it("reads names as clubs write them", () => {
    expect(namesInCell("KAMAKA (2)\nWEZA(1)\n(1 no name)")).toEqual([
      { name: "KAMAKA", quantity: 2 },
      { name: "WEZA", quantity: 1 },
      { name: null, quantity: 1 },
    ]);
    expect(namesInCell("Lei x3; Ana, No name (4), 2 no names")).toEqual([
      { name: "Lei", quantity: 3 },
      { name: "Ana", quantity: 1 },
      { name: null, quantity: 4 },
      { name: null, quantity: 2 },
    ]);
    expect(namesInCell("  ")).toEqual([]);
  });
});

describe("drawnPart", () => {
  it("finds the part of a picture that isn't white", () => {
    const pixels = new Uint8ClampedArray(4 * 4 * 4).fill(255);
    for (const [x, y] of [[1, 1], [2, 2]]) pixels.set([0, 0, 0, 255], (y * 4 + x) * 4);
    expect(drawnPart(pixels, 4, 4)).toEqual([1, 1, 2, 2]);
    expect(drawnPart(new Uint8ClampedArray(16).fill(255), 2, 2)).toEqual([0, 0, 2, 2]);
  });
});
