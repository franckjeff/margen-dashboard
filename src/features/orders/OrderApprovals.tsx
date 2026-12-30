import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { Dialog } from "../../components/Dialog";
import { useNotice } from "../../components/Notice";
import { FormButtons, Needed, Optional, loadingState } from "../../components/ui";
import { expectRows, useDbAction } from "../../data/mutations";
import { keys, type Order } from "../../data/queries";
import { formatDate, formatDay, plural } from "../../lib/format";
import { formValues, orNull } from "../../lib/forms";
import { approvalStepOf, type ApprovalStep } from "../../lib/statusFlow";
import { isDuplicate, messageOf, supabase, unwrap } from "../../lib/supabase";
import { addOrderFile, downloadOrderFile, filesKey } from "./orderFileUpload";
import { useOrderFiles } from "./useOrderFiles";

export { approvalStepOf, type ApprovalStep } from "../../lib/statusFlow";

// What MARGEN approves on an order: its factory's job sheet or PI, one file, which makes it Accepted; then the factory's
// artwork, often several files approved together, which lets production start. The files are in OneDrive; the database
// keeps which were approved, and refuses to move the order on without them, for admins too.
type ToApprove = {
  // Newest first: in Factory Files since the order went to this factory, wherever they were added.
  files: { item_id: string; name: string; added_at: string }[];
  // by: only told to admins.
  approved: { files: { item_id: string; name: string }[]; at: string; by: string | null } | null;
};
export type Approvals = { document_name: "job_sheet" | "pi" | null } & Record<ApprovalStep, ToApprove>;

export function useOrderApprovals(order: Order, enabled = true) {
  return useQuery({
    // The status and factory are part of the key, so moving the order asks again.
    queryKey: [...keys.orderHistory(order.id), "approvals", order.order_status, order.factory_id],
    enabled,
    queryFn: async () => unwrap(await supabase.rpc("order_approvals_state", { order_id: order.id })) as unknown as Approvals,
  });
}

export const documentLabel = (approvals: Pick<Approvals, "document_name"> | null | undefined) =>
  approvals?.document_name === "job_sheet" ? "job sheet" : approvals?.document_name === "pi" ? "PI" : "job sheet or PI";
export const isApproved = (state: ToApprove | null, itemId: string) => Boolean(state?.approved?.files.some((f) => f.item_id === itemId));
const labelOf = (step: ApprovalStep, approvals: Approvals | null | undefined) => (step === "artwork" ? "artwork" : documentLabel(approvals));
const capital = (text: string) => text[0].toUpperCase() + text.slice(1);

// The order details' two lines, for admins and the factory: their files, and whether they're approved.
export function ApprovalLines({ order }: { order: Order }) {
  const approvals = useOrderApprovals(order).data;
  if (!approvals?.document) return null;
  return (["document", "artwork"] as const).map((step) => (
    <div key={step}>
      <dt>{capital(labelOf(step, approvals))}</dt>
      <dd>
        <ApprovalState order={order} state={approvals[step]} after={step === "artwork" && !approvals.document.approved ? documentLabel(approvals) : null} />
      </dd>
    </div>
  ));
}

// after: what has to be approved before this one can be.
function ApprovalState({ order, state: { files, approved }, after }: { order: Order; state: ToApprove; after: string | null }) {
  if (approved) {
    // Older versions left out of the approval aren't new.
    const added = files.filter((f) => f.added_at > approved.at && !approved.files.some((a) => a.item_id === f.item_id));
    return (
      <>
        <FileNames files={approved.files} />
        <div className="muted small">
          Approved by {approved.by ?? "MARGEN"}, {formatDate(approved.at)}
        </div>
        {added.length > 0 && (
          <div className="warn-text small">
            {added.length === 1 ? "1 new file isn't approved" : `${added.length} new files aren't approved`}: {added.map((f) => f.name).join(", ")}
          </div>
        )}
      </>
    );
  }
  if (!files.length)
    return <span className="muted">{["sent_to_factory", "factory_accepted"].includes(order.order_status) ? "Waiting for the factory" : "None"}</span>;
  return (
    <>
      <FileNames files={files} />
      <div className="muted small">{after ? `Can be approved after the ${after}` : "Waiting for MARGEN's approval"}</div>
    </>
  );
}

function FileNames({ files }: { files: { item_id: string; name: string }[] }) {
  return (
    <>
      {files.length > 1 && <div>{files.length} files</div>}
      {files.map((f) => (
        <div key={f.item_id}>{f.name}</div>
      ))}
    </>
  );
}

// The button at the top of the order while a file has to be added or approved: add it when there's none; then MARGEN
// approves it, and the factory waits.
export function ApprovalButton({ order, admin, onOpen }: { order: Order; admin: boolean; onOpen: () => void }) {
  const approvals = useOrderApprovals(order);
  const step = approvalStepOf(order);
  if (!step || approvals.isPending) return null;
  const label = labelOf(step, approvals.data);
  const waiting = Boolean(approvals.data?.[step].files.length);
  if (waiting && !admin) return <span className="muted small">Waiting for MARGEN to approve your {label}.</span>;
  return (
    <button type="button" className="primary step-button" onClick={onOpen}>
      {waiting || approvals.isError ? "Approve" : "Add"} {label}
    </button>
  );
}

// What that button, or the Status menu, opens.
export function ApprovalDialog({ order, admin, onClose }: { order: Order; admin: boolean; onClose: () => void }) {
  const approvals = useOrderApprovals(order);
  // Fixed when it opens: once the order moves on, the window goes rather than turning into the next step's.
  const [step] = useState(() => approvalStepOf(order));
  // Reading the folder is what finds files put straight in OneDrive: the orders lists open this without the order's page.
  const folder = useOrderFiles(order);
  const waiting = step ? approvals.data?.[step].files.length : 0;
  // Fixed too: a file found while someone is choosing theirs doesn't take the window from them.
  const ready = Boolean(approvals.data) && (Boolean(waiting) || !folder.isLoading);
  const [approving, setApproving] = useState<boolean | null>(null);
  if (ready && approving === null) setApproving(admin && Boolean(waiting));
  if (!step || approvalStepOf(order) !== step) return null;
  if (!approvals.data || approving === null)
    return (
      <Dialog title="Approve" onClose={onClose}>
        {loadingState([approvals])}
      </Dialog>
    );
  return approving ? (
    <ApproveFiles order={order} step={step} approvals={approvals.data} onClose={onClose} />
  ) : (
    <AddFile order={order} step={step} approvals={approvals.data} admin={admin} onClose={onClose} />
  );
}

// Adds the job sheet or PI, with the factory's own order ID and the date it expects to ship, or the artwork. The
// factory does it, or MARGEN with what the factory sent another way.
function AddFile({ order, step, approvals, admin, onClose }: { order: Order; step: ApprovalStep; approvals: Approvals; admin: boolean; onClose: () => void }) {
  const queryClient = useQueryClient();
  const { notify } = useNotice();
  const [sent, setSent] = useState<number | null>(null);
  const [chosen, setChosen] = useState<File[]>([]);
  const several = step === "artwork";
  const label = labelOf(step, approvals);
  const id = order.margen_order_id;
  // One job sheet or PI, another taking its place; artwork files add up, the same one only once.
  const choose = (files: File[]) => {
    const usable = files.filter((f) => f.size > 0);
    if (files.length && !usable.length) return notify("error", "That's a folder or an empty file. Choose the files themselves.");
    if (!several && usable.length > 1) return notify("error", `Only one ${label} at a time: drop just that file.`);
    if (usable.length) setChosen((now) => (several ? [...now, ...usable.filter((f) => !now.some((n) => n.name === f.name && n.size === f.size))] : usable));
  };
  const save = async (v: Record<string, string>) => {
    if (!chosen.length) return notify("error", `Choose the ${label} file.`);
    const total = chosen.reduce((n, f) => n + f.size, 0);
    setSent(0);
    try {
      if (step === "document") {
        const changes = { factory_order_id: orNull(v.factory_order_id), estimated_ship_date: orNull(v.estimated_ship_date) };
        if (changes.factory_order_id !== order.factory_order_id || changes.estimated_ship_date !== order.estimated_ship_date) {
          const { data, error } = await supabase.from("orders").update(changes).eq("id", order.id).select("id");
          if (isDuplicate(error)) throw new Error(`Another order already has the factory order ID ${changes.factory_order_id}.`);
          expectRows(unwrap({ data, error } as Parameters<typeof unwrap>[0]) as { id: string }[], "The order wasn't changed. You may not have permission.");
        }
      }
      // One after the other. One that fails doesn't stop the others.
      const failed: string[] = [];
      let why = "";
      let before = 0;
      for (const file of chosen) {
        try {
          await addOrderFile(order.id, step === "document" ? "document" : "factory_artwork", file, (bytes) => setSent((before + bytes) / total));
        } catch (e) {
          failed.push(file.name);
          why = messageOf(e);
        }
        before += file.size;
      }
      if (failed.length === chosen.length) throw new Error(why);
      // Closed even when some failed: sending the same choice again would add the others twice.
      if (failed.length) notify("error", `Couldn't add ${failed.join(", ")}: ${why} The other files were added. Add ${failed.length > 1 ? "those" : "that one"} again under Files.`);
      else notify("success", admin ? `Added the ${label} of order ${id}. Check it, then approve it.` : `Added your ${label} to order ${id}. MARGEN gets an email to approve it.`);
      onClose();
    } catch (e) {
      notify("error", `Couldn't add the ${label}: ${messageOf(e)}`);
      setSent(null);
    } finally {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: keys.orders }),
        queryClient.invalidateQueries({ queryKey: filesKey(order.id) }),
        queryClient.invalidateQueries({ queryKey: keys.orderHistory(order.id) }),
      ]);
    }
  };
  return (
    <Dialog title={`Add ${label}`} onClose={onClose}>
      <form
        className="stack"
        onSubmit={(event) => void save(formValues(event))}
      >
        <p className="muted small">
          {admin
            ? `For a factory that sent it another way, such as by email. You approve the ${label} next.`
            : step === "document"
              ? `Check the items and sizes of order ${id} first: your ${label} says you agree to make it. MARGEN then approves it.`
              : `MARGEN approves the artwork of order ${id}, and then you can start production.`}
        </p>
        <DropFiles name={`${capital(label)} ${several ? "files" : "file"}`} several={several} chosen={chosen} disabled={sent !== null} onFiles={choose} onRemove={(file) => setChosen((now) => now.filter((f) => f !== file))} />
        {step === "document" && (
          <>
            <label>
              <Optional>Factory order ID</Optional>
              <input name="factory_order_id" autoComplete="off" defaultValue={order.factory_order_id ?? ""} placeholder="e.g. RKU12060-M" />
            </label>
            <label>
              <Optional>Estimated shipping date</Optional>
              <input type="date" name="estimated_ship_date" defaultValue={order.estimated_ship_date ?? ""} />
            </label>
          </>
        )}
        {sent !== null && <progress value={sent} max={1} aria-label={`${capital(label)} upload`} />}
        <FormButtons label={`Add ${label}`} cancel={onClose} busy={sent !== null} />
      </form>
    </Dialog>
  );
}

// Drop the file or files on the box, or choose them. While it shows, a file dropped beside the box does nothing: the
// browser would otherwise open it in place of the app.
function DropFiles({ name, several, chosen, disabled, onFiles, onRemove }: { name: string; several: boolean; chosen: File[]; disabled: boolean; onFiles: (files: File[]) => void; onRemove: (file: File) => void }) {
  const [over, setOver] = useState(false);
  useEffect(() => {
    const ignore = (e: DragEvent) => {
      if (!e.dataTransfer?.types.includes("Files")) return;
      e.preventDefault();
      if (e.type === "dragover" && !(e.target as Element).closest?.(".drop-zone")) e.dataTransfer.dropEffect = "none";
    };
    window.addEventListener("dragover", ignore);
    window.addEventListener("drop", ignore);
    return () => {
      window.removeEventListener("dragover", ignore);
      window.removeEventListener("drop", ignore);
    };
  }, []);
  const what = several ? "the files" : "the file";
  return (
    <div className="stack">
      <Needed>{name}</Needed>
      <div
        className={`drop-zone${over ? " drop-over" : ""}`}
        onDragOver={(e) => {
          if (disabled || !e.dataTransfer.types.includes("Files")) return;
          e.preventDefault();
          setOver(true);
        }}
        onDragLeave={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver(false);
        }}
        onDrop={(e) => {
          e.preventDefault();
          setOver(false);
          if (!disabled) onFiles([...e.dataTransfer.files]);
        }}
      >
        <p className="drop-hint">
          {over ? `Drop ${what} to add ${several ? "them" : "it"}` : !chosen.length ? `Drop ${what} here, or` : several ? `${plural(chosen.length, "file")} chosen` : chosen[0].name}
        </p>
        <label className="button small">
          {!chosen.length ? (several ? "Choose files" : "Choose a file") : several ? "Add more" : "Choose another"}
          <input
            type="file"
            className="sr-only"
            aria-label={name}
            multiple={several}
            disabled={disabled}
            data-autofocus
            onChange={(e) => {
              onFiles([...(e.target.files ?? [])]);
              e.target.value = "";
            }}
          />
        </label>
      </div>
      {several && chosen.length > 0 && (
        <ul className="file-list">
          {chosen.map((file) => (
            <li key={`${file.name}-${file.size}`}>
              <span className="file-name">{file.name}</span>
              <span className="file-actions">
                <button type="button" className="small" aria-label={`Remove ${file.name}`} disabled={disabled} onClick={() => onRemove(file)}>
                  Remove
                </button>
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

// MARGEN checks the files against the order and approves them: one job sheet or PI, or the artwork files ticked. None
// is to start with: Factory Files holds other files too.
export function ApproveFiles({ order, step, approvals, onClose }: { order: Order; step: ApprovalStep; approvals: Approvals; onClose: () => void }) {
  const { notify } = useNotice();
  const label = labelOf(step, approvals);
  const id = order.margen_order_id;
  const files = approvals[step].files;
  const approve = useDbAction({
    tables: ["orders"],
    // Closed here, not in the form's onSuccess: the order's new status can take this window's form away before that runs,
    // which would leave the window open.
    run: async (itemIds: string[]) => {
      unwrap(await supabase.rpc("approve_order_files", { order_id: order.id, step, item_ids: itemIds }));
      onClose();
    },
    success: () =>
      step === "document"
        ? `Approved the ${label}. Order ${id} is now Accepted, and its artwork comes next.`
        : `Approved the artwork. The factory can start production of order ${id}.`,
    failure: () => `Couldn't approve the ${label} of order ${id}`,
  });
  return (
    <Dialog title={`Approve ${label}`} onClose={onClose}>
      <form
        className="stack"
        onSubmit={(event) => {
          event.preventDefault();
          const ids = new FormData(event.currentTarget).getAll("item_id").map(String);
          if (!ids.length) return notify("error", "Tick the files you're approving.");
          approve.mutate(ids);
        }}
      >
        <p className="muted small">
          {step === "document"
            ? `Check the items, sizes and quantities against order ${id}. Once it's approved, the order is Accepted.`
            : `Tick every artwork file to use for order ${id}, and leave out anything else, such as old versions, templates or a job sheet. Once they're approved, the factory can start production.`}
        </p>
        <fieldset className="approve-files">
          <legend>{files.length === 1 ? "File" : step === "document" ? "Which file are you approving?" : "Which files are you approving?"}</legend>
          {files.map((file) => (
            <div key={file.item_id} className="approve-file">
              <label>
                {step === "document" ? (
                  <input type="radio" name="item_id" value={file.item_id} defaultChecked={files.length === 1} required />
                ) : (
                  <input type="checkbox" name="item_id" value={file.item_id} />
                )}
                <span>
                  {file.name}
                  <span className="muted small"> · added {formatDate(file.added_at)}</span>
                </span>
              </label>
              <button
                type="button"
                className="small"
                aria-label={`Download ${file.name}`}
                onClick={() => downloadOrderFile(order.id, file.item_id).catch((e) => notify("error", `Couldn't download ${file.name}: ${messageOf(e)}`))}
              >
                Download
              </button>
            </div>
          ))}
        </fieldset>
        {step === "document" && (
          <p className="small">
            Factory order ID: <strong className="mono">{order.factory_order_id ?? "not given yet"}</strong>
            <br />
            Estimated shipping date: <strong>{order.estimated_ship_date ? formatDay(order.estimated_ship_date) : "not given yet"}</strong>
          </p>
        )}
        <FormButtons label={`Approve ${label}`} cancel={onClose} busy={approve.isPending} />
      </form>
    </Dialog>
  );
}
