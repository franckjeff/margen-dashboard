import { SIZES } from "../../lib/constants";
import { CUSTOM_NAME_MAX, cleanCustomName } from "../orders/lines";

// What the public Order Entry page knows about an item: no more than its name and code.
// price_group_id: the item's style, which sets its price (see features/prices/pricing.ts).
// One item in one gender, with its code (see the styles_items_genders migration): its name is "Short Sleeve · Women".
export type EntryItem = {
  id: string;
  item_code: string;
  name: string;
  price_group_id?: string | null;
  image_id?: string | null;
  // Its item and gender, for the item picker on Submit an order.
  catalog_item_id?: string;
  item_name?: string;
  gender?: string;
};
// custom_name: the name printed on these pieces, or null for none.
export type EntryLine = { item_id: string; size: string; custom_name: string | null; quantity: number };

export const MAX_QUANTITY = 99999;

// The club order template. Its Order sheet has one row per item, one column per size, quantities in the cells, for
// pieces without a name. Its Names sheet has one row per name to print: the item, size, name and quantity.
export const TEMPLATE_COLUMNS: [string, number][] = [["Item", 28], ...SIZES.map((s): [string, number] => [s, 6])];
export const templateRows = (items: EntryItem[]) => items.map((i) => [i.name, ...SIZES.map(() => null)]);
export const NAMES_COLUMNS: [string, number][] = [["Item", 28], ["Size", 8], ["Quantity", 10], ["Custom name", 24]];

const squash = (text: unknown) => String(text ?? "").toLowerCase().replace(/[^a-z0-9]/g, "");
// Size headings as clubs may write them: "xl", "XXL" for 2XL, "Size 10".
const SIZE_ALIASES: Record<string, string> = { xxl: "2XL", xxxl: "3XL" };
const sizeOf = (heading: string) => {
  const key = squash(heading).replace(/^size/, "");
  return SIZE_ALIASES[key] ?? SIZES.find((s) => s.toLowerCase() === key);
};

const NOT_TEMPLATE =
  "This file isn't the MARGEN order template: it needs an Item column and a column for each size, or a Names sheet. Download the template and fill it in.";

// Whether a sheet's rows are the Names sheet: a heading row with Item and Custom name (or Name).
const namesHeading = (row: string[]) => row.some((c) => squash(c) === "item") && row.some((c) => ["customname", "name"].includes(squash(c)));
const isNamesSheet = (table: string[][]) => table.some(namesHeading);
const findItem = (items: EntryItem[], name: string) => items.find((i) => squash(i.name) === squash(name) || squash(i.item_code) === squash(name));

// Reads a filled-in template (each sheet's rows of cell text, as readSheets returns them) into order lines: the
// Order sheet's quantities, and the Names sheet's named lines. Problems are listed per row, so the club can fix the
// file; a file that is neither throws.
export function linesFromWorkbook(sheets: { name: string; rows: string[][] }[], items: EntryItem[]): { lines: EntryLine[]; errors: string[] } {
  const names = sheets.find((s) => isNamesSheet(s.rows));
  const grid = sheets.find((s) => s !== names && s.rows.some((row) => row.some((c) => squash(c) === "item")));
  if (!names && !grid) throw new Error(NOT_TEMPLATE);
  const fromGrid = grid ? linesFromSheet(grid.rows, items, Boolean(names)) : { lines: [], errors: [] };
  const fromNames = names ? namedLinesFromSheet(names.rows, items) : { lines: [], errors: [] };
  const lines = [...fromGrid.lines, ...fromNames.lines];
  const errors = [...fromGrid.errors, ...fromNames.errors.map((e) => `Names sheet, ${e.charAt(0).toLowerCase()}${e.slice(1)}`)];
  if (!lines.length && !errors.length) errors.push("No quantities are filled in.");
  return { lines, errors };
}

// The Names sheet: one row per name, with its item, size and quantity. Like the Order sheet, a row counts only when
// its quantity is filled in: an empty quantity, or 0, means none, and the row is skipped.
export function namedLinesFromSheet(table: string[][], items: EntryItem[]): { lines: EntryLine[]; errors: string[] } {
  const headingRow = table.findIndex(namesHeading);
  const headings = table[headingRow] ?? [];
  const column = (...names: string[]) => headings.findIndex((c) => names.includes(squash(c)));
  const [itemColumn, sizeColumn, nameColumn, quantityColumn] = [column("item"), column("size"), column("customname", "name"), column("quantity", "qty")];
  const lines: EntryLine[] = [];
  const errors: string[] = [];
  table.slice(headingRow + 1).forEach((cells, index) => {
    const row = headingRow + index + 2; // the spreadsheet's own row number
    const cell = (c: number) => (c < 0 ? "" : String(cells[c] ?? "").trim());
    const [itemName, sizeText, nameText, quantityText] = [cell(itemColumn), cell(sizeColumn), cell(nameColumn), cell(quantityColumn)];
    if (quantityText === "" || Number(quantityText) === 0) return;
    const item = findItem(items, itemName);
    const size = sizeOf(sizeText);
    const name = cleanCustomName(nameText);
    const quantity = Number(quantityText);
    if (!item) errors.push(itemName ? `Row ${row}: "${itemName}" isn't one of our items.` : `Row ${row}: no item.`);
    else if (!size) errors.push(sizeText ? `Row ${row}: "${sizeText}" isn't one of our sizes.` : `Row ${row}: no size.`);
    else if (!name) errors.push(`Row ${row}: no custom name.`);
    else if (name.length > CUSTOM_NAME_MAX) errors.push(`Row ${row}: "${name}" is longer than ${CUSTOM_NAME_MAX} characters.`);
    else if (!Number.isInteger(quantity) || quantity < 1 || quantity > MAX_QUANTITY)
      errors.push(`Row ${row}: "${quantityText}" isn't a whole number from 1 to ${MAX_QUANTITY}.`);
    else lines.push({ item_id: item.id, size, custom_name: name, quantity });
  });
  return { lines, errors };
}

// The Order sheet: quantities by item and size, without names. allowEmpty: the file has a Names sheet, so an empty
// Order sheet is fine.
export function linesFromSheet(table: string[][], items: EntryItem[], allowEmpty = false): { lines: EntryLine[]; errors: string[] } {
  const headingRow = table.findIndex((row) => row.some((cell) => squash(cell) === "item"));
  const headings = table[headingRow] ?? [];
  const itemColumn = headings.findIndex((cell) => squash(cell) === "item");
  const sizeColumns = headings.flatMap((cell, index) => {
    const size = sizeOf(cell);
    return size ? [{ index, size }] : [];
  });
  if (itemColumn < 0 || !sizeColumns.length) {
    if (allowEmpty) return { lines: [], errors: [] };
    throw new Error(NOT_TEMPLATE);
  }

  const lines: EntryLine[] = [];
  const errors: string[] = [];
  table.slice(headingRow + 1).forEach((cells, index) => {
    const row = headingRow + index + 2; // the spreadsheet's own row number
    const name = String(cells[itemColumn] ?? "").trim();
    const filled = sizeColumns.filter(({ index: column }) => String(cells[column] ?? "").trim() !== "");
    if (!filled.length) return;
    const item = findItem(items, name);
    if (!item) {
      errors.push(name ? `Row ${row}: "${name}" isn't one of our items.` : `Row ${row}: quantities without an item name.`);
      return;
    }
    for (const { index: column, size } of filled) {
      const text = String(cells[column]).trim();
      const quantity = Number(text);
      if (quantity === 0) continue;
      if (!Number.isInteger(quantity) || quantity < 1 || quantity > MAX_QUANTITY) {
        errors.push(`Row ${row}, size ${size}: "${text}" isn't a whole number from 1 to ${MAX_QUANTITY}.`);
      } else {
        lines.push({ item_id: item.id, size, custom_name: null, quantity });
      }
    }
  });
  if (!lines.length && !errors.length && !allowEmpty) errors.push("No quantities are filled in.");
  return { lines, errors };
}

// Adds lines to a list; the same item, size and custom name is kept once, with the quantities added up.
export function mergeLines(current: EntryLine[], added: EntryLine[]): EntryLine[] {
  const merged = current.map((l) => ({ ...l }));
  for (const line of added) {
    const same = merged.find((l) => l.item_id === line.item_id && l.size === line.size && l.custom_name === line.custom_name);
    if (same) same.quantity += line.quantity;
    else merged.push({ ...line });
  }
  return merged;
}
