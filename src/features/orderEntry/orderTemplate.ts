import { SIZES, sizesOf } from "../../lib/constants";
import { cellName } from "../../lib/styledWorkbook";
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
  // Its style's name and place in the styles' order, to group the item picker by style.
  style_name?: string;
  style_position?: number;
  // Its style's sizes (none: every size).
  style_sizes?: string[] | null;
  // false: its style has no name print, so it can't have a custom name.
  takes_names?: boolean;
};
// custom_name: the name printed on these pieces, or null for none.
export type EntryLine = { item_id: string; size: string; custom_name: string | null; quantity: number };

export const MAX_QUANTITY = 99999;

// The club order template (made by brandedTemplate.ts) has a sheet per style, with blocks of items across and sizes
// down. Above each block's headings is a hidden row: ITEMS_MARK, then in each item's quantity column its id and code,
// and NAMES_MARK over its names column. Its add-ons have one too, with their ids, and "Yes" or "No" under them.
// Older templates are still read: one row per item and one column per size (a sheet per style, with add-ons to type
// "yes" beside, or one Order sheet), and a Names sheet with one row per name.
export const ITEMS_MARK = "margen:items";
export const ADDONS_MARK = "margen:add-ons";
export const NAMES_MARK = "names";

// What the template needs to know about the styles and their add-ons (see the style_addons migration).
// sizes: the style's sizes (none: every size).
export type TemplateStyle = { id: string; name: string; sizes?: string[] | null };
export type TemplateAddon = { id: string; style_id: string; label: string; charge: string };
const ADDON_HEADING = "Add-ons";

// A style's sheet name: Excel allows 31 characters and none of []:*?/\, and the Names sheet keeps its name.
export const sheetNameOf = (style: string) => {
  const name = style.replace(/[[\]:*?/\\]/g, " ").replace(/\s+/g, " ").trim().slice(0, 31) || "Items";
  return squash(name) === "names" ? `${name} items` : name;
};

const squash = (text: unknown) => String(text ?? "").toLowerCase().replace(/[^a-z0-9]/g, "");
// Size headings as clubs may write them: "xl", "XXL" for 2XL, "2XS" for XXS, "Size 10", "one size" or "OS".
const SIZE_ALIASES: Record<string, string> = { "2xs": "XXS", xxl: "2XL", xxxl: "3XL", xxxxl: "4XL", os: "One Size", osfa: "One Size", onesizefitsall: "One Size" };
const sizeOf = (heading: string) => {
  const key = squash(heading).replace(/^size/, "");
  return SIZE_ALIASES[key] ?? SIZES.find((s) => squash(s) === key);
};
// Whether an item comes in a size: one of its style's sizes (a style with none chosen has them all).
const madeIn = (item: EntryItem, size: string) => sizesOf(item.style_sizes).includes(size);
const notMadeIn = (item: EntryItem, size: string) => {
  const sizes = sizesOf(item.style_sizes);
  return `${item.name} doesn't come in size ${size}${item.style_name ? `: ${item.style_name} come in ${sizes.join(", ")}` : ""}.`;
};

const NOT_TEMPLATE =
  "This file isn't the MARGEN order template. Download the template, fill it in and upload it again.";

// Whether a sheet's rows are the Names sheet: a heading row with Item and Custom name (or Name).
const namesHeading = (row: string[]) => row.some((c) => squash(c) === "item") && row.some((c) => ["customname", "name"].includes(squash(c)));
const isNamesSheet = (table: string[][]) => table.some(namesHeading);
const findItem = (items: EntryItem[], name: string) => items.find((i) => squash(i.name) === squash(name) || squash(i.item_code) === squash(name));

const lowerFirst = (e: string) => `${e.charAt(0).toLowerCase()}${e.slice(1)}`;
const isAddonHeading = (cells: string[]) => squash(cells[0]) === squash(ADDON_HEADING);
// "yes", "x" or a tick count as wanted; empty, "no", "0" or "false" don't.
const wanted = (text: string) => text.trim() !== "" && !["no", "n", "0", "false"].includes(squash(text));

const isMark = (row: string[], mark: string) => String(row[0] ?? "").trim() === mark;
const cellAt = (row: number, column: number) => cellName(row + 1, column + 1);

// The names in one cell, one per line or separated by commas: "KAMAKA (2), WEZA, (1 no name)" is two KAMAKA, one WEZA
// and one piece without a name (null).
export function namesInCell(text: string): { name: string | null; quantity: number }[] {
  return text
    .split(/[\n\r,;]+/)
    .map((part) => part.trim())
    .filter(Boolean)
    .map((part) => {
      const without = /^\(?\s*(?:(\d+)\s*x?\s*)?(?:no|without) names?\s*\)?(?:\s*\(\s*x?\s*(\d+)\s*\))?$/i.exec(part);
      if (without) return { name: null, quantity: Number(without[1] ?? without[2] ?? 1) };
      const counted = /^(.*\S)\s*\(\s*x?\s*(\d+)\s*x?\s*\)$/i.exec(part) ?? /^(.*\S)\s+x\s*(\d+)$/i.exec(part);
      return counted ? { name: cleanCustomName(counted[1]), quantity: Number(counted[2]) } : { name: cleanCustomName(part), quantity: 1 };
    });
}

// Reads the template with blocks: each hidden row says which item is in which column, and the rows under it give the
// size in their first cell, until the block's total. Problems name the sheet and cell to fix.
function linesFromBlocks(sheets: { name: string; rows: string[][] }[], items: EntryItem[], addons: TemplateAddon[]) {
  const lines: EntryLine[] = [];
  const errors: string[] = [];
  const addonIds: string[] = [];
  for (const { name: sheet, rows } of sheets) {
    const text = (row: number, column: number) => String(rows[row]?.[column] ?? "").trim();
    // The marked columns of a hidden row, with the heading under each.
    const marked = (row: number) =>
      rows[row].flatMap((cell, column) => {
        const mark = String(cell ?? "").trim();
        return column > 0 && mark && mark !== NAMES_MARK ? [{ column, mark, label: text(row + 1, column), named: text(row, column + 1) === NAMES_MARK }] : [];
      });
    rows.forEach((cells, start) => {
      if (isMark(cells, ADDONS_MARK)) {
        for (const { column, mark, label } of marked(start)) {
          if (!wanted(text(start + 2, column))) continue;
          if (addons.some((a) => a.id === mark)) addonIds.push(mark);
          else errors.push(`${sheet} sheet, cell ${cellAt(start + 2, column)}: "${label}" is no longer one of the add-ons. Download the template again.`);
        }
      }
      if (!isMark(cells, ITEMS_MARK)) return;
      const columns = marked(start).map((c) => {
        const [id, ...code] = c.mark.split(" ");
        // By its id, or by its code when the item was made again.
        return { ...c, item: items.find((i) => i.id === id) ?? findItem(items, code.join(" ")) };
      });
      for (let row = start + 2; row < rows.length; row++) {
        const heading = text(row, 0);
        if (squash(heading) === "total" || rows[row].some((c) => [ITEMS_MARK, ADDONS_MARK].includes(String(c ?? "").trim()))) break;
        if (squash(heading) === "size") continue;
        for (const { column, item, label, named } of columns) {
          const quantityText = text(row, column);
          const namesText = named ? text(row, column + 1) : "";
          const quantity = Number(quantityText.replace(/,(?=\d{3}\b)/g, ""));
          if (quantityText === "" && !namesText) continue;
          const where = `${sheet} sheet, cell ${cellAt(row, column)}`;
          const size = squash(heading) === "quantity" && item ? sizesOf(item.style_sizes)[0] : sizeOf(heading);
          if (!item) {
            if (quantity !== 0) errors.push(`${where}: "${label}" is no longer one of our items. Download the template again.`);
          } else if (!size) errors.push(heading ? `${where}: "${heading}" isn't one of our sizes.` : `${where}: there's no size at the start of this row.`);
          else if (quantityText === "") errors.push(`${where}: there are names beside it, but no quantity.`);
          else if (!Number.isInteger(quantity) || quantity < 0 || quantity > MAX_QUANTITY)
            errors.push(`${where}: "${quantityText}" isn't a whole number from 1 to ${MAX_QUANTITY}.`);
          else if (!madeIn(item, size)) {
            if (quantity) errors.push(`${where}: ${notMadeIn(item, size)}`);
          } else {
            const names = namesInCell(namesText);
            const total = names.reduce((sum, n) => sum + n.quantity, 0);
            const beside = `${sheet} sheet, cell ${cellAt(row, column + 1)}`;
            const long = names.find((n) => n.name && n.name.length > CUSTOM_NAME_MAX);
            if (names.some((n) => n.name !== null) && item.takes_names === false) errors.push(`${beside}: ${item.name} can't have names printed.`);
            else if (long) errors.push(`${beside}: "${long.name}" is longer than ${CUSTOM_NAME_MAX} characters.`);
            else if (names.length && total !== quantity)
              errors.push(
                `${beside}: the names add up to ${total}, but the quantity is ${quantity}.${total < quantity ? ` Add (${quantity - total} no name) if the others have no name.` : ""}`,
              );
            else if (quantity)
              for (const n of names.length ? names : [{ name: null, quantity }])
                if (n.quantity) lines.push({ item_id: item.id, size, custom_name: n.name || null, quantity: n.quantity });
          }
        }
      }
    });
  }
  if (!lines.length && !errors.length) errors.push("No quantities are filled in.");
  return { lines: mergeLines([], lines), errors, addon_ids: [...new Set(addonIds)] };
}

// Reads a filled-in template (each sheet's rows of cell text, as readSheets returns them) into order lines: every
// style sheet's quantities and the add-ons marked yes, and the Names sheet's named lines. Problems are listed per row,
// so the club can fix the file; a file that is neither throws. addon_ids is null when the file has no add-ons part
// (an older template), so the order's add-ons are left as they are.
export function linesFromWorkbook(
  sheets: { name: string; rows: string[][] }[],
  items: EntryItem[],
  styles: TemplateStyle[] = [],
  addons: TemplateAddon[] = [],
): { lines: EntryLine[]; errors: string[]; addon_ids: string[] | null } {
  if (sheets.some((s) => s.rows.some((row) => isMark(row, ITEMS_MARK)))) return linesFromBlocks(sheets, items, addons);
  const names = sheets.find((s) => isNamesSheet(s.rows));
  const grids = sheets.filter((s) => s !== names && s.rows.some((row) => row.some((c) => squash(c) === "item")));
  if (!names && !grids.length) throw new Error(NOT_TEMPLATE);
  const lines: EntryLine[] = [];
  const errors: string[] = [];
  let addonIds: string[] | null = null;
  for (const grid of grids) {
    const read = linesFromSheet(grid.rows, items, Boolean(names) || grids.length > 1);
    lines.push(...read.lines);
    errors.push(...(grids.length > 1 ? read.errors.map((e) => `${grid.name} sheet, ${lowerFirst(e)}`) : read.errors));
    // The sheet's add-ons: its style's, found by the sheet's name, or any with that name.
    const heading = grid.rows.findIndex(isAddonHeading);
    if (heading < 0) continue;
    addonIds ??= [];
    const style = styles.find((s) => squash(sheetNameOf(s.name)) === squash(grid.name));
    grid.rows.slice(heading + 1).forEach((cells, index) => {
      const [label, mark] = [String(cells[0] ?? "").trim(), String(cells[1] ?? "")];
      if (!wanted(mark)) return;
      const same = addons.filter((a) => a.charge !== "named" && squash(a.label) === squash(label));
      const addon = same.find((a) => a.style_id === style?.id) ?? (same.length === 1 ? same[0] : undefined);
      const where = `${grid.name} sheet, row ${heading + index + 2}`;
      if (!addon) errors.push(label ? `${where}: "${label}" isn't one of the add-ons.` : `${where}: no add-on name.`);
      else if (!addonIds?.includes(addon.id)) addonIds?.push(addon.id);
    });
  }
  const fromNames = names ? namedLinesFromSheet(names.rows, items) : { lines: [], errors: [] };
  lines.push(...fromNames.lines);
  errors.push(...fromNames.errors.map((e) => `Names sheet, ${lowerFirst(e)}`));
  if (!lines.length && !errors.length) errors.push("No quantities are filled in.");
  return { lines, errors, addon_ids: addonIds };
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
    const oneSize = item && !sizeText && sizesOf(item.style_sizes).length === 1 ? sizesOf(item.style_sizes)[0] : undefined;
    const size = oneSize ?? sizeOf(sizeText);
    const name = cleanCustomName(nameText);
    const quantity = Number(quantityText);
    if (!item) errors.push(itemName ? `Row ${row}: "${itemName}" isn't one of our items.` : `Row ${row}: no item.`);
    else if (!size) errors.push(sizeText ? `Row ${row}: "${sizeText}" isn't one of our sizes.` : `Row ${row}: no size.`);
    else if (!madeIn(item, size)) errors.push(`Row ${row}: ${notMadeIn(item, size)}`);
    else if (!name) errors.push(`Row ${row}: no custom name.`);
    else if (item.takes_names === false)
      errors.push(`Row ${row}: ${item.name} can't have a custom name${item.style_name ? `: ${item.style_name} have no name print` : ""}.`);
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
  // The items end where the style's add-ons start.
  const addonsAt = table.findIndex((cells, i) => i > headingRow && isAddonHeading(cells));
  table.slice(headingRow + 1, addonsAt < 0 ? undefined : addonsAt).forEach((cells, index) => {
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
      } else if (!madeIn(item, size)) {
        errors.push(`Row ${row}: ${notMadeIn(item, size)}`);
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
