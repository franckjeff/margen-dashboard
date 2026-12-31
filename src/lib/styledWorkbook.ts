import { loadSheetJS } from "./spreadsheet";

// Writes an Excel file with colours, pictures, choices and totals, which SheetJS can't: the parts of an .xlsx file as
// XML, zipped with SheetJS's own zip. It knows only what the order template needs (see features/orderEntry/brandedTemplate.ts).

export type CellLook = {
  bold?: boolean;
  underline?: boolean;
  size?: number;
  color?: string;
  fill?: string;
  border?: boolean;
  align?: "left" | "center" | "right";
  // Kept as text, so a name like "007" stays as typed.
  text?: boolean;
};
// value: text or a number; formula: without its "=". link: a cell to go to, such as 'Hats'!A1.
type Cell = CellLook & { value?: string | number; formula?: string; link?: string };
// A picture's bytes, by a key: the same key is stored once in the file.
export type Picture = { key: string; type: "png" | "jpeg"; data: Uint8Array; width: number; height: number };
// from/to in cells (0-based), or a place and size in pixels inside a cell. crop: the parts left out, 0 to 1.
type Placed = { picture: Picture; alt: string } & (
  | { kind: "span"; toCol: number; toRow: number; crop: { top: number; right: number; bottom: number } }
  | { kind: "at"; row: number; col: number; x: number; y: number; width: number; height: number }
);

export const columnName = (column: number): string => (column > 26 ? columnName(Math.floor((column - 1) / 26)) : "") + String.fromCharCode(65 + ((column - 1) % 26));
export const cellName = (row: number, column: number) => `${columnName(column)}${row}`;
// Excel's column widths are in characters of 7 pixels.
const CHARACTER = 7;
const DEFAULT_ROW = 20;

// One sheet being made. Rows and columns count from 1, as in Excel; heights are in pixels.
export class StyledSheet {
  cells = new Map<number, Map<number, Cell>>();
  heights = new Map<number, number>();
  hidden = new Set<number>();
  merges: string[] = [];
  pictures: Placed[] = [];
  quantities: string[] = [];
  choices: string[] = [];
  constructor(
    public name: string,
    public tab: string,
    public widths: number[],
  ) {}
  put(row: number, column: number, cell: Cell) {
    const cells = this.cells.get(row) ?? new Map<number, Cell>();
    cells.set(column, { ...cells.get(column), ...cell });
    this.cells.set(row, cells);
  }
  // The same look on a run of cells, joined into one with the first one's text.
  join(row: number, from: number, to: number, cell: Cell) {
    const { value, link, ...look } = cell;
    for (let c = from; c <= to; c++) this.put(row, c, look);
    this.put(row, from, { value, link });
    if (to > from) this.merges.push(`${cellName(row, from)}:${cellName(row, to)}`);
  }
  height(row: number, pixels: number) {
    this.heights.set(row, pixels);
  }
  width(from = 1, to = this.widths.length) {
    return this.widths.slice(from - 1, to).reduce((sum, w) => sum + w * CHARACTER, 0);
  }
  get lastRow() {
    return Math.max(...this.cells.keys());
  }
  get tall() {
    let sum = 0;
    for (let r = 1; r <= this.lastRow; r++) if (!this.hidden.has(r)) sum += this.heights.get(r) ?? DEFAULT_ROW;
    return sum;
  }
}

// Control characters an XML file can't hold.
const NOT_IN_XML = /[^\P{Cc}\t\n\r]/gu;
const esc = (text: string) =>
  text.replace(NOT_IN_XML, "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/\n/g, "&#10;");
const HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
const MAIN = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
const OFFICE = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const PACKAGE = "http://schemas.openxmlformats.org/package/2006";
const DRAWING = "http://schemas.openxmlformats.org/drawingml/2006";
const EMU = 9525; // in a pixel

// Every different look once, as Excel keeps them.
class Looks {
  fonts = ['<font><sz val="11"/><name val="Calibri"/><family val="2"/></font>'];
  fills = ['<fill><patternFill patternType="none"/></fill>', '<fill><patternFill patternType="gray125"/></fill>'];
  formats = ['<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>'];
  private index(list: string[], xml: string) {
    const at = list.indexOf(xml);
    return at < 0 ? list.push(xml) - 1 : at;
  }
  of({ bold, underline, size = 10, color = "282828", fill, border, align = "center", text }: CellLook) {
    const font = this.index(
      this.fonts,
      `<font>${bold ? "<b/>" : ""}${underline ? "<u/>" : ""}<sz val="${size}"/><color rgb="FF${color}"/><name val="Arial"/><family val="2"/></font>`,
    );
    const paint = fill ? this.index(this.fills, `<fill><patternFill patternType="solid"><fgColor rgb="FF${fill}"/><bgColor indexed="64"/></patternFill></fill>`) : 0;
    return this.index(
      this.formats,
      `<xf numFmtId="${text ? 49 : 0}" fontId="${font}" fillId="${paint}" borderId="${border ? 1 : 0}" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="${align}" vertical="center" wrapText="1"${align === "center" ? "" : ' indent="1"'}/></xf>`,
    );
  }
  xml() {
    const edge = (side: string) => `<${side} style="thin"><color rgb="FFC9D3D9"/></${side}>`;
    return `${HEAD}<styleSheet xmlns="${MAIN}"><fonts count="${this.fonts.length}">${this.fonts.join("")}</fonts><fills count="${this.fills.length}">${this.fills.join("")}</fills><borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border><border>${["left", "right", "top", "bottom"].map(edge).join("")}<diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="${this.formats.length}">${this.formats.join("")}</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles><dxfs count="1"><dxf><font><b/><color rgb="FF035C84"/></font><fill><patternFill patternType="solid"><bgColor rgb="FFBFE3F3"/></patternFill></fill></dxf></dxfs></styleSheet>`;
  }
}

function sheetXml(sheet: StyledSheet, looks: Looks, first: boolean) {
  const rows = [...new Set([...sheet.cells.keys(), ...sheet.heights.keys()])].sort((a, b) => a - b);
  const links: string[] = [];
  const data = rows.map((r) => {
    const cells = [...(sheet.cells.get(r) ?? new Map<number, Cell>())].sort(([a], [b]) => a - b).map(([c, { value, formula, link, ...look }]) => {
      const at = cellName(r, c);
      if (link) links.push(`<hyperlink ref="${at}" location="${esc(link)}"/>`);
      const style = `r="${at}" s="${looks.of(look)}"`;
      if (formula !== undefined) return `<c ${style}><f>${esc(formula)}</f><v>0</v></c>`;
      if (typeof value === "number") return `<c ${style}><v>${value}</v></c>`;
      if (value) return `<c ${style} t="inlineStr"><is><t xml:space="preserve">${esc(value)}</t></is></c>`;
      return `<c ${style}/>`;
    });
    const height = sheet.heights.get(r);
    return `<row r="${r}"${height ? ` ht="${height * 0.75}" customHeight="1"` : ""}${sheet.hidden.has(r) ? ' hidden="1"' : ""}>${cells.join("")}</row>`;
  });
  // Filled quantities and a chosen Yes turn blue.
  const glow = [
    ...sheet.quantities.map((ref) => ({ ref, formula: (at: string) => `AND(ISNUMBER(${at}),${at}>0)` })),
    ...sheet.choices.map((ref) => ({ ref, formula: (at: string) => `${at}="Yes"` })),
  ].map(({ ref, formula }, i) => `<conditionalFormatting sqref="${ref}"><cfRule type="expression" dxfId="0" priority="${i + 1}"><formula>${esc(formula(ref.split(":")[0]))}</formula></cfRule></conditionalFormatting>`);
  const checks = [
    sheet.quantities.length &&
      `<dataValidation type="whole" allowBlank="1" showErrorMessage="1" errorTitle="Quantity" error="Type a whole number, such as 12." sqref="${sheet.quantities.join(" ")}"><formula1>0</formula1><formula2>99999</formula2></dataValidation>`,
    sheet.choices.length &&
      `<dataValidation type="list" allowBlank="1" showErrorMessage="1" errorTitle="Add-on" error="Choose Yes or No." sqref="${sheet.choices.join(" ")}"><formula1>"Yes,No"</formula1></dataValidation>`,
  ].filter(Boolean);
  const wide = sheet.width() > sheet.tall * 1.2;
  return `${HEAD}<worksheet xmlns="${MAIN}" xmlns:r="${OFFICE}"><sheetPr><tabColor rgb="FF${sheet.tab}"/><pageSetUpPr fitToPage="1"/></sheetPr><dimension ref="A1:${cellName(sheet.lastRow, sheet.widths.length)}"/><sheetViews><sheetView showGridLines="0"${first ? ' tabSelected="1"' : ""} workbookViewId="0"/></sheetViews><sheetFormatPr defaultRowHeight="15"/><cols>${sheet.widths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join("")}</cols><sheetData>${data.join("")}</sheetData>${sheet.merges.length ? `<mergeCells count="${sheet.merges.length}">${sheet.merges.map((m) => `<mergeCell ref="${m}"/>`).join("")}</mergeCells>` : ""}${glow.join("")}${checks.length ? `<dataValidations count="${checks.length}">${checks.join("")}</dataValidations>` : ""}${links.length ? `<hyperlinks>${links.join("")}</hyperlinks>` : ""}<printOptions horizontalCentered="1"/><pageMargins left="0.4" right="0.4" top="0.4" bottom="0.4" header="0.2" footer="0.2"/><pageSetup paperSize="9" orientation="${wide ? "landscape" : "portrait"}" fitToHeight="1"/>${sheet.pictures.length ? '<drawing r:id="rId1"/>' : ""}</worksheet>`;
}

function drawingXml(pictures: Placed[], idOf: (picture: Picture) => string) {
  const anchors = pictures.map((p, i) => {
    const crop = p.kind === "span" ? `<a:srcRect t="${Math.round(p.crop.top * 100000)}" r="${Math.round(p.crop.right * 100000)}" b="${Math.round(p.crop.bottom * 100000)}"/>` : "";
    const size = p.kind === "at" ? `cx="${Math.round(p.width * EMU)}" cy="${Math.round(p.height * EMU)}"` : 'cx="0" cy="0"';
    const pic = `<xdr:pic><xdr:nvPicPr><xdr:cNvPr id="${i + 2}" name="Picture ${i + 1}" descr="${esc(p.alt)}"/><xdr:cNvPicPr><a:picLocks noChangeAspect="1"/></xdr:cNvPicPr></xdr:nvPicPr><xdr:blipFill><a:blip r:embed="${idOf(p.picture)}"/>${crop}<a:stretch><a:fillRect/></a:stretch></xdr:blipFill><xdr:spPr><a:xfrm><a:off x="0" y="0"/><a:ext ${size}/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></xdr:spPr></xdr:pic><xdr:clientData/>`;
    const place = (tag: string, col: number, x: number, row: number, y: number) =>
      `<xdr:${tag}><xdr:col>${col}</xdr:col><xdr:colOff>${Math.round(x * EMU)}</xdr:colOff><xdr:row>${row}</xdr:row><xdr:rowOff>${Math.round(y * EMU)}</xdr:rowOff></xdr:${tag}>`;
    return p.kind === "span"
      ? `<xdr:twoCellAnchor>${place("from", 0, 0, 0, 0)}${place("to", p.toCol, 0, p.toRow, 0)}${pic}</xdr:twoCellAnchor>`
      : `<xdr:oneCellAnchor>${place("from", p.col - 1, p.x, p.row - 1, p.y)}<xdr:ext ${size}/>${pic}</xdr:oneCellAnchor>`;
  });
  return `${HEAD}<xdr:wsDr xmlns:xdr="${DRAWING}/spreadsheetDrawing" xmlns:a="${DRAWING}/main" xmlns:r="${OFFICE}">${anchors.join("")}</xdr:wsDr>`;
}

const relations = (list: { id: string; type: string; target: string }[]) =>
  `${HEAD}<Relationships xmlns="${PACKAGE}/relationships">${list.map((r) => `<Relationship Id="${r.id}" Type="${OFFICE}/${r.type}" Target="${r.target}"/>`).join("")}</Relationships>`;

// The file's parts, by their path in the zip.
export function workbookParts(sheets: StyledSheet[]): Map<string, string | Uint8Array> {
  const parts = new Map<string, string | Uint8Array>();
  const looks = new Looks();
  const media = new Map<string, string>();
  const drawings: number[] = [];
  sheets.forEach((sheet, i) => {
    const n = i + 1;
    parts.set(`xl/worksheets/sheet${n}.xml`, sheetXml(sheet, looks, i === 0));
    if (!sheet.pictures.length) return;
    drawings.push(n);
    parts.set(`xl/worksheets/_rels/sheet${n}.xml.rels`, relations([{ id: "rId1", type: "drawing", target: `../drawings/drawing${n}.xml` }]));
    const used: string[] = [];
    const idOf = (picture: Picture) => {
      let path = media.get(picture.key);
      if (!path) {
        path = `image${media.size + 1}.${picture.type}`;
        media.set(picture.key, path);
        parts.set(`xl/media/${path}`, picture.data);
      }
      if (!used.includes(path)) used.push(path);
      return `rId${used.indexOf(path) + 1}`;
    };
    parts.set(`xl/drawings/drawing${n}.xml`, drawingXml(sheet.pictures, idOf));
    parts.set(`xl/drawings/_rels/drawing${n}.xml.rels`, relations(used.map((path, at) => ({ id: `rId${at + 1}`, type: "image", target: `../media/${path}` }))));
  });
  parts.set("xl/styles.xml", looks.xml());
  parts.set(
    "xl/workbook.xml",
    `${HEAD}<workbook xmlns="${MAIN}" xmlns:r="${OFFICE}"><bookViews><workbookView activeTab="0"/></bookViews><sheets>${sheets.map((s, i) => `<sheet name="${esc(s.name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join("")}</sheets><calcPr calcId="191029" fullCalcOnLoad="1"/></workbook>`,
  );
  parts.set(
    "xl/_rels/workbook.xml.rels",
    relations([...sheets.map((_, i) => ({ id: `rId${i + 1}`, type: "worksheet", target: `worksheets/sheet${i + 1}.xml` })), { id: `rId${sheets.length + 1}`, type: "styles", target: "styles.xml" }]),
  );
  parts.set("_rels/.rels", relations([{ id: "rId1", type: "officeDocument", target: "xl/workbook.xml" }]));
  const kind = (path: string, type: string) => `<Override PartName="/${path}" ContentType="application/vnd.openxmlformats-officedocument.${type}+xml"/>`;
  parts.set(
    "[Content_Types].xml",
    `${HEAD}<Types xmlns="${PACKAGE}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/><Default Extension="jpeg" ContentType="image/jpeg"/>${kind("xl/workbook.xml", "spreadsheetml.sheet.main")}${kind("xl/styles.xml", "spreadsheetml.styles")}${sheets.map((_, i) => kind(`xl/worksheets/sheet${i + 1}.xml`, "spreadsheetml.worksheet")).join("")}${drawings.map((n) => kind(`xl/drawings/drawing${n}.xml`, "drawing")).join("")}</Types>`,
  );
  return parts;
}

// The file itself.
export async function styledWorkbook(sheets: StyledSheet[]): Promise<Uint8Array<ArrayBuffer>> {
  const { CFB } = await loadSheetJS();
  const zip = CFB.utils.cfb_new({ root: "R" });
  const utf8 = new TextEncoder();
  for (const [path, content] of workbookParts(sheets)) CFB.utils.cfb_add(zip, `/${path}`, typeof content === "string" ? utf8.encode(content) : content);
  return new Uint8Array(CFB.write(zip, { fileType: "zip", type: "array", compression: true }));
}

export const XLSX_TYPE = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
export async function downloadStyledWorkbook(fileName: string, sheets: StyledSheet[]) {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob([await styledWorkbook(sheets)], { type: XLSX_TYPE }));
  link.download = fileName;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 10_000);
}
