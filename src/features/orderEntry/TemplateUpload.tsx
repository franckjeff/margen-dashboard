import { useState } from "react";
import { Optional } from "../../components/ui";
import { usePrices } from "../../data/queries";
import { readSheets } from "../../lib/spreadsheet";
import { messageOf } from "../../lib/supabase";
import { downloadOrderTemplate } from "./downloadOrderTemplate";
import { type EntryItem, linesFromWorkbook } from "./orderTemplate";

// The order template: download it, fill it in, and upload it to add its items and add-ons to the order form.
export function TemplateUpload({
  items,
  prices,
  takesNames,
  hasLines,
  onRead,
  onError,
}: {
  items: EntryItem[];
  prices: ReturnType<typeof usePrices>;
  takesNames: (item?: EntryItem) => boolean;
  hasLines: boolean;
  onRead: (read: ReturnType<typeof linesFromWorkbook>, fileName: string) => void;
  onError: (message: string) => void;
}) {
  const [fileProblems, setFileProblems] = useState<string[]>([]);
  const [making, setMaking] = useState(false);
  // The items as the order template reads them: with their style's sizes, and whether they take names.
  const fileItems = items.map((i) => ({ ...i, takes_names: takesNames(i) }));

  async function downloadTemplate() {
    if (!prices.data) return;
    setMaking(true);
    try {
      await downloadOrderTemplate(items, prices.data);
    } catch (problem) {
      onError(`Couldn't create the template: ${messageOf(problem)}`);
    } finally {
      setMaking(false);
    }
  }

  async function readTemplate(file: File) {
    try {
      const read = linesFromWorkbook(await readSheets(file), fileItems, prices.data?.styles ?? [], prices.data?.addons ?? []);
      setFileProblems(read.errors);
      onRead(read, file.name);
    } catch (problem) {
      setFileProblems([]);
      onError(problem instanceof Error && problem.message.startsWith("This file") ? problem.message : `Couldn't read ${file.name}: ${messageOf(problem)}`);
    }
  }

  return (
    <div className="public-upload">
      <p className="muted small">
        Ordering a lot? <button type="button" className="link-button" onClick={downloadTemplate} disabled={!prices.data || making}>{making ? "Making the template…" : "Download the order template"}</button>:
        it has a sheet per style, with pictures. Fill in the quantities, the names to print and the add-ons you want, then upload it here.
      </p>
      <label>
        <Optional>Upload the filled-in template</Optional>
        <input
          type="file"
          accept=".xlsx,.xls,.csv"
          onChange={(event) => {
            const file = event.target.files?.[0];
            if (file) readTemplate(file);
            event.target.value = "";
          }}
        />
      </label>
      {fileProblems.length > 0 && (
        <div className="notice error">
          <p>Some of the file couldn't be used{hasLines ? "; the rest was added" : ""}:</p>
          <ul>
            {fileProblems.map((p) => (
              <li key={p}>{p}</li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
