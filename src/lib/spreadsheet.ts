// SheetJS is only downloaded when someone imports a file or downloads a spreadsheet:
// the dynamic import puts it in its own chunk, outside the app's first load.
export const loadSheetJS = () => import("xlsx");

// The first sheet of an Excel or CSV file, as rows of cell text.
export async function readFirstSheet(file: File): Promise<string[][]> {
  const XLSX = await loadSheetJS();
  const book = XLSX.read(await file.arrayBuffer());
  return XLSX.utils.sheet_to_json<string[]>(book.Sheets[book.SheetNames[0]], { header: 1, raw: false, defval: "" });
}

// Every sheet of an Excel file (a CSV file has one), with its name and rows of cell text.
export async function readSheets(file: File): Promise<{ name: string; rows: string[][] }[]> {
  const XLSX = await loadSheetJS();
  const book = XLSX.read(await file.arrayBuffer());
  return book.SheetNames.map((name) => ({
    name,
    rows: XLSX.utils.sheet_to_json<string[]>(book.Sheets[name], { header: 1, raw: false, defval: "" }),
  }));
}

// A sheet to save. columns: [heading, width in characters]; dates become real Excel dates.
export type SheetToSave = { name: string; columns: [string, number][]; rows: unknown[][] };

// Saves a workbook with these sheets, in this order.
export async function downloadSheets(fileName: string, sheets: SheetToSave[]) {
  const XLSX = await loadSheetJS();
  const book = XLSX.utils.book_new();
  for (const { name, columns, rows } of sheets) {
    const sheet = XLSX.utils.aoa_to_sheet([columns.map(([heading]) => heading), ...rows], { cellDates: true, dateNF: "yyyy-mm-dd" });
    sheet["!cols"] = columns.map(([, wch]) => ({ wch }));
    // Excel limits sheet names to 31 characters.
    XLSX.utils.book_append_sheet(book, sheet, name.slice(0, 31));
  }
  XLSX.writeFile(book, fileName);
}

// Saves a one-sheet workbook.
export const downloadSheet = (fileName: string, sheetName: string, columns: [string, number][], rows: unknown[][]) =>
  downloadSheets(fileName, [{ name: sheetName, columns, rows }]);
