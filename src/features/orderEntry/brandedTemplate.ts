import { JUNIOR_SIZES, sizesOf } from "../../lib/constants";
import { cellName, type Picture, StyledSheet } from "../../lib/styledWorkbook";
import { genderLabel, genderOrder } from "../prices/pricing";
import { ADDONS_MARK, ITEMS_MARK, NAMES_MARK, sheetNameOf, type TemplateAddon, type TemplateStyle } from "./orderTemplate";

// The order template clubs download: a "Start here" sheet, then a sheet per style in MARGEN's look, made from the
// items, sizes, add-ons and front images of the moment. Sizes go down the side and items across, in a block per
// gender (or per item, when that makes fewer), with a Names cell beside each quantity where the style prints names.
// Above each block's headings is a hidden row with its items' ids, which is how linesFromWorkbook reads the file back:
// it still works after an item is renamed, or when someone adds a row.

export type TemplateItem = {
  id: string;
  item_code: string;
  name: string;
  // The item without its gender, and its gender ("" for none).
  item_name: string;
  gender: string;
  catalog_item_id: string;
  style_id: string | null;
  position: number;
  image_id?: string | null;
};
// The banner's photo and logo, and the items' front images by their id. Whatever is missing is left out.
export type TemplatePictures = { banner?: Picture; logo?: Picture; items: Record<string, Picture> };

const OCEAN = "0476A8";
const CORAL = "B84A60";
const TEAL = "14807A";
const INK = "282828";
const OLIVE = "454A40";
const SOFT = "F1F5F7";
const TOTAL = "DCEEF6";
const DEEP = "035C84";
const MUTED = "5F6B72";
const WHITE = "FFFFFF";
const GENDER_COLORS: Record<string, string> = { men: OCEAN, women: CORAL, junior: TEAL };
const HEAD = { bold: true, fill: SOFT, border: true } as const;
export const START_SHEET = "Start here";

type Column = { item: TemplateItem; label: string };
type Block = { title: string; color: string; columns: Column[]; sizes: string[] };

const byPlace = (a: TemplateItem, b: TemplateItem) => a.position - b.position || a.item_name.localeCompare(b.item_name) || genderOrder(a.gender) - genderOrder(b.gender);
const distinct = <T,>(list: T[]) => [...new Set(list)];

// A style that comes in several sizes: a block per gender, or per item when there are fewer items than genders.
export function sizedBlocks(items: TemplateItem[], sizes: string[]): Block[] {
  const kids = sizes.filter((s) => JUNIOR_SIZES.includes(s));
  const others = sizes.filter((s) => !JUNIOR_SIZES.includes(s));
  // Kids' sizes go with Junior, and the others with everyone else, when a style has both.
  const sizesFor = (genders: string[]) => {
    if (!kids.length || !others.length) return sizes;
    if (genders.every((g) => g === "junior")) return kids;
    return genders.includes("junior") ? sizes : others;
  };
  const genders = distinct(items.map((i) => i.gender)).sort((a, b) => genderOrder(a) - genderOrder(b));
  const names = distinct(items.map((i) => i.catalog_item_id));
  if (genders.length > names.length) {
    return names.map((id, n) => {
      const own = items.filter((i) => i.catalog_item_id === id);
      return {
        title: own[0].item_name,
        color: [OCEAN, INK, TEAL, CORAL][n % 4],
        columns: own.map((item) => ({ item, label: genderLabel(item.gender) || item.item_name })),
        sizes: sizesFor(own.map((i) => i.gender)),
      };
    });
  }
  return genders.map((gender) => ({
    title: genderLabel(gender) || "Items",
    color: GENDER_COLORS[gender] ?? INK,
    columns: items.filter((i) => i.gender === gender).map((item) => ({ item, label: item.item_name })),
    sizes: sizesFor([gender]),
  }));
}

// A One Size style: "RIDGE 5 Panel - Embroidery Front Logo" goes in a block "Embroidery Front Logo", with the others
// that end the same way; items without such an ending share the last block.
export function oneSizeBlocks(items: TemplateItem[], styleName: string, sizes: string[]): Block[] {
  const parts = items.map((item) => {
    const cut = item.name.lastIndexOf(" - ");
    return cut > 0 ? { item, label: item.name.slice(0, cut), group: item.name.slice(cut + 3) } : { item, label: item.name, group: "" };
  });
  const groups = distinct(parts.map((p) => p.group)).filter(Boolean);
  const blocks: Block[] = groups.map((group, n) => ({ title: group, color: [OCEAN, TEAL, CORAL][n % 3], columns: parts.filter((p) => p.group === group), sizes }));
  const rest = parts.filter((p) => !p.group);
  if (rest.length) {
    const title = rest.length === 1 ? rest[0].item.item_name.replace(/\s*\([^)]*\)\s*$/, "") || rest[0].item.item_name : groups.length ? `Other ${styleName.toLowerCase()}` : styleName;
    blocks.push({ title, color: groups.length ? INK : OCEAN, columns: rest, sizes });
  }
  return blocks;
}

// The banner over the sheet's first row, and the dark line with its title under it.
function top(sheet: StyledSheet, title: string, { banner, logo }: TemplatePictures, tall: number, link: boolean) {
  const last = sheet.widths.length;
  const wide = sheet.width();
  sheet.height(1, tall);
  for (let c = 1; c <= last; c++) sheet.put(1, c, { fill: OCEAN });
  if (banner) {
    // As much of the photo as the banner's shape shows: from its middle, or from its left.
    const shown = (tall / wide) * (banner.width / banner.height);
    const cut = Math.max(0, 1 - shown) / 2;
    sheet.pictures.push({ kind: "span", picture: banner, alt: "", toCol: last, toRow: 1, crop: { top: cut, bottom: cut, right: Math.max(0, 1 - 1 / shown) } });
  }
  if (logo) {
    const height = tall > 100 ? 64 : 40;
    sheet.pictures.push({ kind: "at", picture: logo, alt: "MARGEN Customs", row: 1, col: 1, x: 20, y: (tall - height) / 2, height, width: (height * logo.width) / logo.height });
  } else sheet.put(1, 1, { value: "MARGEN CUSTOMS", bold: true, size: 14, color: WHITE, align: "left" });
  sheet.height(2, 40);
  sheet.join(2, 1, link ? last - 1 : last, { value: title, bold: true, size: 15, color: WHITE, fill: INK, align: "left" });
  if (link) sheet.put(2, last, { value: START_SHEET, underline: true, size: 9, color: WHITE, fill: INK, align: "right", link: `'${START_SHEET}'!A1` });
  sheet.height(3, 13);
}

function bar(sheet: StyledSheet, row: number, last: number, title: string, fill: string) {
  sheet.join(row, 1, last, { value: title, bold: true, size: 12, color: WHITE, fill, align: "left" });
  sheet.height(row, 32);
}

const totalLook = { bold: true, fill: TOTAL, border: true, color: DEEP, size: 11 } as const;

// One block. Gives back the row after it and its totals' cells.
function putBlock(sheet: StyledSheet, start: number, block: Block, named: boolean, pictures: TemplatePictures) {
  const step = named ? 3 : 1;
  const span = named ? 2 : 1;
  const at = block.columns.map((_, i) => 2 + i * step);
  bar(sheet, start, at[at.length - 1] + span - 1, block.title, block.color);
  let row = start + 1;
  const drawn = block.columns.map(({ item }) => pictures.items[item.image_id ?? ""]);
  if (drawn.some(Boolean)) {
    const tall = 96;
    sheet.height(row, tall + 14);
    drawn.forEach((picture, i) => {
      if (!picture) return;
      const room = sheet.width(at[i], at[i] + span - 1);
      const scale = Math.min((room - 12) / picture.width, tall / picture.height);
      const [width, height] = [picture.width * scale, picture.height * scale];
      sheet.pictures.push({ kind: "at", picture, alt: block.columns[i].item.name, row, col: at[i], x: (room - width) / 2, y: 7 + tall - height, width, height });
    });
    row++;
  }
  // The hidden row the app reads.
  sheet.put(row, 1, { value: ITEMS_MARK });
  block.columns.forEach(({ item }, i) => {
    sheet.put(row, at[i], { value: `${item.id} ${item.item_code}` });
    if (named) sheet.put(row, at[i] + 1, { value: NAMES_MARK });
  });
  sheet.hidden.add(row++);
  const oneSize = block.sizes.length === 1;
  const labels = block.columns.map((c) => c.label);
  sheet.height(row, labels.some((l, i) => l.length * 8 > sheet.width(at[i], at[i] + span - 1)) ? 42 : 30);
  sheet.put(row, 1, named ? {} : { ...HEAD, value: oneSize ? undefined : "Size" });
  labels.forEach((value, i) => sheet.join(row, at[i], at[i] + span - 1, { ...HEAD, value, size: 11 }));
  row++;
  if (named) {
    const small = { ...HEAD, bold: false, size: 9, color: MUTED };
    sheet.height(row, 23);
    sheet.put(row, 1, { ...small, value: "Size", bold: true });
    for (const c of at) {
      sheet.put(row, c, { ...small, value: "Quantity" });
      sheet.put(row, c + 1, { ...small, value: "Names to print" });
    }
    row++;
  }
  const first = row;
  for (const size of block.sizes) {
    // Rows with names keep Excel's own height, so they grow with the names.
    if (!named) sheet.height(row, oneSize ? 29 : 25);
    sheet.put(row, 1, { ...HEAD, value: oneSize ? "Quantity" : /^\d+$/.test(size) ? Number(size) : size });
    for (const c of at) {
      sheet.put(row, c, { border: true, size: 11 });
      if (named) sheet.put(row, c + 1, { border: true, align: "left", text: true });
    }
    row++;
  }
  const ranges = at.map((c) => (oneSize ? cellName(first, c) : `${cellName(first, c)}:${cellName(row - 1, c)}`));
  sheet.quantities.push(...ranges);
  sheet.height(row, oneSize ? 21 : 27);
  if (oneSize) return { next: row + 1, totals: at.map((c) => cellName(first, c)) };
  sheet.put(row, 1, { ...totalLook, value: "Total", size: 10, color: OCEAN });
  at.forEach((c, i) => {
    sheet.put(row, c, { ...totalLook, formula: `SUM(${ranges[i]})` });
    if (named) sheet.put(row, c + 1, { fill: TOTAL, border: true });
  });
  sheet.height(row + 1, 21);
  return { next: row + 2, totals: at.map((c) => cellName(row, c)) };
}

function putAddons(sheet: StyledSheet, start: number, styleName: string, addons: TemplateAddon[], named: boolean) {
  const at = addons.map((_, i) => 2 + i * (named ? 3 : 1));
  const span = named ? 2 : 1;
  bar(sheet, start, at[at.length - 1] + span - 1, `Add-ons for all ${styleName.toLowerCase()} in this order`, OLIVE);
  if (addons.length === 1 && !named) sheet.height(start, 44);
  const [mark, heading, answer] = [start + 1, start + 2, start + 3];
  sheet.hidden.add(mark);
  sheet.put(mark, 1, { value: ADDONS_MARK });
  sheet.height(heading, 42);
  sheet.height(answer, 29);
  sheet.put(heading, 1, HEAD);
  sheet.put(answer, 1, { ...HEAD, value: "Yes or No" });
  addons.forEach((addon, i) => {
    sheet.put(mark, at[i], { value: addon.id });
    sheet.join(heading, at[i], at[i] + span - 1, { ...HEAD, value: addon.label });
    sheet.join(answer, at[i], at[i] + span - 1, { border: true, size: 11 });
    sheet.choices.push(cellName(answer, at[i]));
  });
}

const EXAMPLE_NAMES = ["KAMAKA (2)\nWEZA (1)", "KAWAI (1)\n(3 no name)"];

function startSheet(totals: { sheet: string; cells: string[] }[], named: { label: string }[] | null, hasAddons: boolean, pictures: TemplatePictures) {
  const sheet = new StyledSheet(START_SHEET, OCEAN, [18, 16, 26, 16, 26]);
  top(sheet, "Team order form", pictures, 150, false);
  const steps: [string, string, number][] = [
    ["Pick", "Open the sheet of each product you want. The totals below link to them.", 27],
    ["Quantities", "Type how many you want beside each size, in the white cells. They turn blue as you fill them in.", 43],
  ];
  if (named) {
    steps.push([
      "Names",
      "To print names, write each name with how many of it in brackets, as in the example. One per line (Alt+Enter on Windows, Option+Return on a Mac), or separated by commas. Names must add up to the quantity: count pieces without a name as (1 no name).",
      80,
    ]);
  }
  if (hasAddons) steps.push(["Add-ons", `Choose Yes for the ones you want.${named ? " Printing a name is an add-on too, charged for each piece with a name." : ""}`, 43]);
  steps.push(["Send", "Save the file, then upload it on the order form.", 27]);
  let row = 4;
  for (const [title, text, height] of steps) {
    sheet.put(row, 1, { value: title, bold: true, size: 11, color: OCEAN, align: "left" });
    sheet.join(row, 2, 5, { value: text, size: 10.5, align: "left" });
    sheet.height(row++, height);
  }
  sheet.height(row++, 16);
  if (named) {
    bar(sheet, row++, 5, "Example, not part of your order", OLIVE);
    const [one, two] = [named[0].label, named[1]?.label ?? named[0].label];
    ["Size", one, "Names to print", two, "Names to print"].forEach((value, i) => sheet.put(row, i + 1, { ...HEAD, value }));
    sheet.height(row++, 30);
    [["M", 3, EXAMPLE_NAMES[0], undefined], ["L", 4, EXAMPLE_NAMES[1], 2]].forEach(([size, quantity, names, other]) => {
      sheet.put(row, 1, { ...HEAD, value: size });
      sheet.put(row, 2, { value: quantity, border: true, color: MUTED });
      sheet.put(row, 3, { value: names, border: true, color: MUTED, align: "left" });
      sheet.put(row, 4, { value: other, border: true, color: MUTED });
      sheet.put(row, 5, { border: true });
      sheet.height(row++, 43);
    });
    sheet.height(row++, 16);
  }
  bar(sheet, row++, 2, "Your order so far", OCEAN);
  const first = row;
  for (const { sheet: name, cells } of totals) {
    const quoted = `'${name.replace(/'/g, "''")}'`;
    sheet.put(row, 1, { value: name, link: `${quoted}!A1`, underline: true, size: 10.5, color: OCEAN, border: true, align: "left" });
    sheet.put(row, 2, { formula: cells.map((c) => `${quoted}!${c}`).join("+"), size: 11, border: true });
    sheet.height(row++, 27);
  }
  sheet.put(row, 1, { value: "Total pieces", bold: true, size: 11, color: WHITE, fill: INK, border: true, align: "left" });
  sheet.put(row, 2, { formula: totals.length ? `SUM(${cellName(first, 2)}:${cellName(row - 1, 2)})` : "0", bold: true, size: 13, color: WHITE, fill: INK, border: true });
  sheet.height(row, 35);
  return sheet;
}

// The template's sheets: Start here, then one per style with items, in the styles' order, and last the items without
// a style.
export function brandedTemplate(allItems: TemplateItem[], styles: TemplateStyle[], addons: TemplateAddon[], pictures: TemplatePictures): StyledSheet[] {
  const items = [...allItems].sort(byPlace);
  const used = new Set([START_SHEET.toLowerCase()]);
  const unique = (name: string) => {
    let n = name;
    for (let i = 2; used.has(n.toLowerCase()); i++) n = `${name.slice(0, 28)} ${i}`;
    used.add(n.toLowerCase());
    return n;
  };
  const known = new Set(styles.map((s) => s.id));
  const groups = [
    ...styles.map((s) => ({ id: s.id, name: s.name, sizes: sizesOf(s.sizes), own: items.filter((i) => i.style_id === s.id) })),
    { id: "", name: "Other items", sizes: sizesOf(null), own: items.filter((i) => !i.style_id || !known.has(i.style_id)) },
  ].filter((g) => g.own.length);

  const totals: { sheet: string; cells: string[] }[] = [];
  let example: { label: string }[] | null = null;
  const sheets = groups.map(({ id, name, sizes, own }, n) => {
    const ticks = addons.filter((a) => a.style_id === id && a.charge !== "named");
    const named = addons.some((a) => a.style_id === id && a.charge === "named");
    const blocks = sizes.length === 1 ? oneSizeBlocks(own, name, sizes) : sizedBlocks(own, sizes);
    const across = Math.max(ticks.length, ...blocks.map((b) => b.columns.length));
    const width = across <= 2 ? 30 : across <= 4 ? 27 : 22;
    const widths = named
      ? [10, ...Array.from({ length: Math.max(across, 2) }, (_, i) => (i ? [1.7, 10, 20] : [10, 20])).flat()]
      : // A sheet with one column gets an empty one beside it, so the banner has room.
        [14, ...Array.from({ length: across }, () => width), ...(across === 1 ? [16] : [])];
    const sheet = new StyledSheet(unique(sheetNameOf(name)), [OCEAN, TEAL, CORAL][n % 3], widths);
    top(sheet, name, pictures, 84, true);
    if (named) example ??= blocks[0].columns;
    const cells: string[] = [];
    let row = 4;
    for (const block of blocks) {
      const put = putBlock(sheet, row, block, named, pictures);
      cells.push(...put.totals);
      row = put.next;
    }
    if (ticks.length) putAddons(sheet, row, name, ticks, named);
    totals.push({ sheet: sheet.name, cells });
    return sheet;
  });
  return [startSheet(totals, example, addons.some((a) => a.charge !== "named" && groups.some((g) => g.id === a.style_id)), pictures), ...sheets];
}
