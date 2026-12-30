import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Dialog } from "../../components/Dialog";
import { FormButtons } from "../../components/ui";
import { useDbAction } from "../../data/mutations";
import { useItems, useOrderLines, usePrices, type Order } from "../../data/queries";
import { plural } from "../../lib/format";
import { downloadSheets, readSheets } from "../../lib/spreadsheet";
import { supabase, unwrap } from "../../lib/supabase";
import { SIZES } from "../../lib/constants";
import { linesFromWorkbook, mergeLines, templateSheets, type EntryItem, type EntryLine } from "../orderEntry/orderTemplate";
import { addonsText, takesNames } from "../prices/pricing";
import { FolderForm, call, filesKey, sendFile, type Listing } from "./OrderFiles";
import { planItemChanges, type UploadMode } from "./itemChanges";

const messageOf = (problem: unknown) => (problem instanceof Error ? problem.message : String(problem));

// Upload items: an admin picks a filled-in order template (the same file clubs fill in on Submit an order). The
// window shows what it read; saving puts the spreadsheet in the order's MARGEN Files in OneDrive, in the folder only admins see, then adds its
// lines to the order's items, or puts them in place of the current ones, and the add-ons marked yes to the order's
// (in place of them, with Replace). The order needs its OneDrive folder first.
export function UploadItems({ order, onClose }: { order: Order; onClose: () => void }) {
  const queryClient = useQueryClient();
  const items = useItems();
  const prices = usePrices();
  const orderLines = useOrderLines(order.id);
  // The same listing as the order's Files card: it says whether the order's folder is set up.
  const files = useQuery({ queryKey: filesKey(order.id), queryFn: () => call<Listing>({ action: "list", order_id: order.id }) });
  const [file, setFile] = useState<File | null>(null);
  const [lines, setLines] = useState<EntryLine[]>([]);
  // The add-ons marked yes in the file, or null when it has no add-ons part (an older template).
  const [addonIds, setAddonIds] = useState<string[] | null>(null);
  const [problems, setProblems] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [mode, setMode] = useState<UploadMode>("add");
  const [over, setOver] = useState(false);

  const current = orderLines.data ?? [];
  const known = items.data ?? [];
  const styles = prices.data?.styles ?? [];
  const addons = prices.data?.addons ?? [];
  // The items with their style's sizes and whether they take names, so the file is checked against them.
  const withSizes = known.map((i) => {
    const style = styles.find((s) => s.id === i.catalog?.style_id);
    return { ...i, style_name: style?.name, style_sizes: style?.sizes, takes_names: takesNames(prices.data?.addons, style?.id) };
  });
  const addonNames = addons.map((a) => ({ ...a, style: styles.find((s) => s.id === a.style_id)?.name ?? "" }));
  const nameOf = (id: string) => known.find((i) => i.id === id)?.name ?? "Unknown item";
  const sorted = [...lines].sort(
    (a, b) => nameOf(a.item_id).localeCompare(nameOf(b.item_id)) || SIZES.indexOf(a.size) - SIZES.indexOf(b.size) || (a.custom_name ?? "").localeCompare(b.custom_name ?? ""),
  );
  const pieces = lines.reduce((sum, l) => sum + l.quantity, 0);
  const folderReady = files.data?.set_up === true;

  async function read(chosen: File | undefined) {
    setFile(null);
    setLines([]);
    setAddonIds(null);
    setProblems([]);
    setError(null);
    if (!chosen) return;
    try {
      const result = linesFromWorkbook(await readSheets(chosen), withSizes, styles, addons);
      setFile(chosen);
      setLines(mergeLines([], result.lines));
      setAddonIds(result.addon_ids ?? null);
      setProblems(result.errors);
    } catch (problem) {
      setError(problem instanceof Error && problem.message.startsWith("This file") ? problem.message : `Couldn't read ${chosen.name}: ${messageOf(problem)}`);
    }
  }

  async function downloadTemplate() {
    try {
      const styleOf = (i: EntryItem) => known.find((k) => k.id === i.id)?.catalog?.style_id ?? null;
      await downloadSheets("margen-order-template.xlsx", templateSheets(known, styleOf, styles, addons));
    } catch (problem) {
      setError(`Couldn't create the template: ${messageOf(problem)}`);
    }
  }

  const save = useDbAction({
    tables: ["order_items", "orders"],
    run: async ({ chosen, wanted, how, ticked }: { chosen: File; wanted: EntryLine[]; how: UploadMode; ticked: string[] | null }) => {
      // The spreadsheet first: if OneDrive refuses it, the items aren't touched.
      const { upload_url } = await call<{ upload_url: string }>({ action: "upload", order_id: order.id, part: "margen", private: true, name: chosen.name, size: chosen.size });
      const itemId = await sendFile(upload_url, chosen, () => undefined);
      if (itemId) await call({ action: "uploaded", order_id: order.id, part: "margen", item_id: itemId }).catch(() => null);
      await queryClient.invalidateQueries({ queryKey: filesKey(order.id) });

      const plan = planItemChanges(current, wanted, how);
      if (plan.remove.length) unwrap(await supabase.from("order_items").delete().in("id", plan.remove));
      for (const { id, quantity } of plan.update) unwrap(await supabase.from("order_items").update({ quantity }).eq("id", id));
      if (plan.insert.length) unwrap(await supabase.from("order_items").insert(plan.insert.map((l) => ({ ...l, order_id: order.id }))));
      // The file's add-ons: added to the order's, or in place of them with Replace. A file without add-ons leaves them.
      if (ticked) {
        const next = how === "replace" ? ticked : [...new Set([...(order.addon_ids ?? []), ...ticked])];
        if (next.join() !== (order.addon_ids ?? []).join()) unwrap(await supabase.from("orders").update({ addon_ids: next }).eq("id", order.id));
      }
    },
    success: ({ chosen, wanted, how }) =>
      `${how === "replace" ? "Replaced the items with" : "Added"} ${plural(wanted.reduce((s, l) => s + l.quantity, 0), "piece")} from ${chosen.name}. The spreadsheet is in MARGEN Files, where only admins see it.`,
    failure: ({ chosen }) => `Couldn't upload the items from ${chosen.name}`,
  });

  const ready = file && lines.length > 0 && problems.length === 0 && folderReady;

  return (
    <Dialog title="Upload items" onClose={onClose}>
      {/* Its own form, outside the window's: forms can't hold forms. */}
      {files.data && !folderReady && (
        <div className="dialog-body upload-folder">
          <p>
            <strong>First, the order&apos;s OneDrive folder.</strong> This order doesn&apos;t have one yet, so the spreadsheet has
            nowhere to go. Say which client or event folder it goes in; then choose the spreadsheet below.
          </p>
          <FolderForm order={order} current={files.data.path ?? null} suggested={files.data.suggested_path ?? null} closeNames={files.data.close_paths} />
        </div>
      )}
      <form
        className="dialog-body"
        onSubmit={async (event) => {
          event.preventDefault();
          if (!ready) return;
          await save.mutateAsync({ chosen: file, wanted: lines, how: current.length ? mode : "add", ticked: addonIds }).then(onClose, () => undefined);
        }}
      >
        <p className="muted">
          Choose a filled-in MARGEN order template: the same file clubs fill in on Submit an order.{" "}
          <button type="button" className="link-button" onClick={downloadTemplate} disabled={items.isPending || prices.isPending}>
            Download the template
          </button>
        </p>

        {files.isPending ? (
          <p className="muted">Checking the order&apos;s OneDrive folder…</p>
        ) : files.isError ? (
          <p className="error">Couldn&apos;t reach the order&apos;s OneDrive folder: {messageOf(files.error)}</p>
        ) : !folderReady ? null : (
          // Drop the spreadsheet anywhere on the box, or choose it.
          <div
            className={`drop-zone${over ? " drop-over" : ""}`}
            onDragOver={(e) => {
              if (![...e.dataTransfer.types].includes("Files")) return;
              e.preventDefault();
              setOver(true);
            }}
            onDragLeave={(e) => {
              if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver(false);
            }}
            onDrop={(e) => {
              e.preventDefault();
              setOver(false);
              if (!items.isPending) void read(e.dataTransfer.files[0]);
            }}
          >
            <p className="drop-hint">{over ? "Drop the spreadsheet to read it" : file ? file.name : "Drop the spreadsheet here, or"}</p>
            <label className="button small">
              {file ? "Choose another" : "Choose a spreadsheet"}
              <input type="file" accept=".xlsx,.xls,.csv" hidden data-autofocus onChange={(e) => read(e.target.files?.[0])} disabled={items.isPending} />
            </label>
          </div>
        )}

        {error && (
          <p className="notice error" role="alert">
            {error}
          </p>
        )}
        {problems.length > 0 && (
          <div className="notice error upload-problems" role="alert">
            <p>Fix {problems.length === 1 ? "this row" : "these rows"} in the spreadsheet, then choose it again:</p>
            <ul>
              {problems.map((p) => (
                <li key={p}>{p}</li>
              ))}
            </ul>
          </div>
        )}

        {lines.length > 0 && (
          <>
            <p>
              <strong>{plural(pieces, "piece")}</strong> on {plural(lines.length, "line")} in {file?.name}:
            </p>
            <div className="table-wrap">
              <table className="static">
                <thead>
                  <tr>
                    <th>Item</th>
                    <th>Size</th>
                    <th className="num">Qty</th>
                    <th>Custom name</th>
                  </tr>
                </thead>
                <tbody>
                  {sorted.map((l) => (
                    <tr key={`${l.item_id}|${l.size}|${l.custom_name ?? ""}`}>
                      <td>{nameOf(l.item_id)}</td>
                      <td>{l.size}</td>
                      <td className="num">{l.quantity}</td>
                      <td>{l.custom_name ?? ""}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {addonIds && (
              <p>
                <strong>Add-ons:</strong> {addonsText(addonIds, addonNames)}
              </p>
            )}
          </>
        )}

        {lines.length > 0 && current.length > 0 && (
          <fieldset className="choice-list">
            <legend>The order already has {plural(current.reduce((s, l) => s + l.quantity, 0), "piece")}</legend>
            <label className="choice">
              <input type="radio" name="mode" value="add" checked={mode === "add"} onChange={() => setMode("add")} />
              <span>
                <strong>Add to the current items</strong>
                <span className="choice-line">The same item, size and name adds to its quantity.</span>
              </span>
            </label>
            <label className="choice">
              <input type="radio" name="mode" value="replace" checked={mode === "replace"} onChange={() => setMode("replace")} />
              <span>
                <strong>Replace the current items</strong>
                <span className="choice-line">The order ends up with exactly the spreadsheet&apos;s lines.</span>
              </span>
            </label>
          </fieldset>
        )}

        <FormButtons label="Upload items" cancel={onClose} busy={save.isPending} disabled={!ready} />
      </form>
    </Dialog>
  );
}
