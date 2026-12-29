import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { useConfirm } from "../../components/Confirm";
import { Dialog } from "../../components/Dialog";
import { useDbAction } from "../../data/mutations";
import { type DesignLocation, useDesignLocations, useTasks } from "../../data/queries";
import { formatDate, plural } from "../../lib/format";
import { supabase } from "../../lib/supabase";
import { type Picking, callDesigns, showPath } from "./designApi";
import { FolderBrowser } from "./FolderPick";

type Designer = { id: string; name: string };

// On a Designer's row in Users: how many OneDrive folders are approved for them, opening the list.
export function DesignFoldersButton({ designer }: { designer: Designer }) {
  const [open, setOpen] = useState(false);
  const all = useDesignLocations();
  const n = (all.data ?? []).filter((l) => l.designer_id === designer.id && !l.removed_at).length;
  return (
    <>
      <button type="button" className="link-button small" onClick={() => setOpen(true)}>
        Design folders{all.data ? ` (${n})` : ""}
      </button>
      {open && <DesignLocationsDialog designer={designer} onClose={() => setOpen(false)} />}
    </>
  );
}

// The OneDrive folders a Designer may use: what's approved, by whom, and adding or removing one. Admins only.
export function DesignLocationsDialog({ designer, onClose }: { designer: Designer; onClose: () => void }) {
  const ask = useConfirm();
  const all = useDesignLocations();
  const tasks = useTasks();
  const [adding, setAdding] = useState(false);
  const theirs = (all.data ?? []).filter((l) => l.designer_id === designer.id);
  const active = theirs.filter((l) => !l.removed_at);
  const removed = theirs.filter((l) => l.removed_at);
  const remove = useDbAction({
    tables: ["design_locations"],
    run: async (l: DesignLocation) => {
      const { error } = await supabase.rpc("remove_design_location", { p_location: l.id });
      if (error) throw error;
    },
    success: (l) => `${designer.name} can't see ${showPath(l.path)} in the Dashboard any more. Nothing changed in OneDrive.`,
    failure: (l) => `Couldn't remove ${showPath(l.path)}`,
  });
  const confirmRemove = async (l: DesignLocation) => {
    const using = (tasks.data ?? []).filter((t) => t.status !== "done" && t.design?.location_id === l.id);
    const listed = using
      .slice(0, 8)
      .map((t) => `#${t.number} ${t.title}`)
      .join(", ");
    const parts = [
      `Remove ${showPath(l.path)}?`,
      `${designer.name} stops seeing it in the Dashboard straight away. Nothing is deleted or unshared in OneDrive.`,
      using.length > 0 && `${plural(using.length, "open task")} will need another folder: ${listed}${using.length > 8 ? "…" : "."}`,
    ];
    if (await ask(parts.filter(Boolean).join("\n\n"))) remove.mutate(l);
  };

  return (
    <Dialog title={`Design folders for ${designer.name}`} onClose={onClose}>
      <div className="stack">
        <p className="muted small">
          {designer.name} sees every folder and file inside these, on their design tasks. This doesn&apos;t share or unshare anything in OneDrive itself: that&apos;s still done there.
        </p>
        {all.isPending ? (
          <p className="muted">Loading…</p>
        ) : all.isError ? (
          <p className="error-text">Couldn&apos;t load the folders. Close this and try again.</p>
        ) : active.length ? (
          <ul className="file-list">
            {active.map((l) => (
              <li key={l.id}>
                <span className="file-name">
                  {showPath(l.path)}
                  <span className="muted small block">
                    Approved by {l.approved_by_name ?? "an admin"}, {formatDate(l.approved_at)}
                  </span>
                </span>
                <button type="button" className="small danger" disabled={remove.isPending} onClick={() => void confirmRemove(l)}>
                  Remove
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p>No folders approved yet.</p>
        )}
        {adding ? (
          <ApproveFolder designer={designer} onDone={() => setAdding(false)} />
        ) : (
          <div className="form-actions">
            <button type="button" className="primary" onClick={() => setAdding(true)}>
              Add a folder
            </button>
            <button type="button" onClick={onClose}>
              Close
            </button>
          </div>
        )}
        {removed.length > 0 && (
          <details>
            <summary>Removed ({removed.length})</summary>
            <ul className="muted small">
              {removed.map((l) => (
                <li key={l.id}>
                  {showPath(l.path)}: approved by {l.approved_by_name ?? "an admin"}, {formatDate(l.approved_at)}; removed by {l.removed_by_name ?? "an admin"}, {formatDate(l.removed_at!)}
                </li>
              ))}
            </ul>
          </details>
        )}
      </div>
    </Dialog>
  );
}

// Finding the folder in MARGEN's OneDrive, one level at a time.
function ApproveFolder({ designer, onDone }: { designer: Designer; onDone: () => void }) {
  const [folderId, setFolderId] = useState<string | null>(null);
  const [confirmed, setConfirmed] = useState<string | null>(null);
  const level = useQuery({
    queryKey: ["designLocations", "browse", folderId],
    queryFn: () => callDesigns<Picking>({ action: "browse", ...(folderId ? { folder_id: folderId } : {}) }),
    placeholderData: (before) => before,
  });
  const here = level.data;
  const approve = useDbAction({
    tables: ["design_locations"],
    run: (id: string) => callDesigns({ action: "approve", designer_id: designer.id, folder_id: id, confirmed: confirmed === id }),
    success: () => `${designer.name} can now use ${showPath(here?.path)}.`,
    failure: () => "Couldn't approve the folder",
  });
  if (level.isError)
    return (
      <p className="error-text">
        {level.error.message}{" "}
        <button type="button" className="link-button" onClick={() => void level.refetch()}>
          Try again
        </button>
      </p>
    );
  if (!here) return <p className="muted">Opening OneDrive…</p>;
  return (
    <div className="stack">
      <FolderBrowser trail={here.trail} folders={here.folders} busy={level.isFetching} onOpen={setFolderId} />
      {here.refused ? (
        <p className="muted small">{here.refused}</p>
      ) : (
        <>
          <p className="small">
            {designer.name} will see <strong>every folder and file</strong> inside {showPath(here.path)}.
          </p>
          {here.prices && (
            <label className="check-line price-warning">
              <input type="checkbox" checked={confirmed === here.id} onChange={(e) => setConfirmed(e.target.checked ? here.id : null)} /> This is a client&apos;s or an order&apos;s folder, which
              may hold prices. {designer.name} may see them.
            </label>
          )}
        </>
      )}
      <div className="form-actions">
        <button
          type="button"
          className="primary"
          disabled={Boolean(here.refused) || level.isFetching || approve.isPending || (here.prices && confirmed !== here.id)}
          onClick={() => approve.mutate(here.id, { onSuccess: onDone })}
        >
          {approve.isPending ? "Approving…" : "Approve this folder"}
        </button>
        <button type="button" onClick={onDone}>
          Cancel
        </button>
      </div>
    </div>
  );
}
