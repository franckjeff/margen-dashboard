import { useQuery } from "@tanstack/react-query";
import { type ReactNode, useEffect, useState } from "react";
import { useSignedIn } from "../../auth/AuthProvider";
import { useDesignLocations } from "../../data/queries";
import { foldersInPath, pathProblem } from "../../../supabase/functions/design-files/names";
import { type FolderRef, type Picking, callDesigns, folderNameFrom, showPath } from "./designApi";
import { DesignLocationsDialog } from "./DesignLocations";

// The folders of one level, to open one, with the way back up. Used to approve a folder and to choose a task's.
export function FolderBrowser({ trail, folders, busy, onOpen }: { trail: FolderRef[]; folders: FolderRef[]; busy: boolean; onOpen: (id: string) => void }) {
  return (
    <div className="folder-browser" aria-busy={busy}>
      <Trail trail={trail} onOpen={onOpen} />
      {folders.length ? (
        <ul>
          {folders.map((f) => (
            <li key={f.id}>
              <button type="button" className="folder-open" disabled={busy} onClick={() => onOpen(f.id)}>
                <FolderIcon /> {f.name}
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="muted small">{busy ? "Loading…" : "No folders inside this one."}</p>
      )}
    </div>
  );
}

export function Trail({ trail, onOpen }: { trail: FolderRef[]; onOpen: (id: string) => void }) {
  return (
    <nav className="folder-trail" aria-label="Folders">
      {trail.map((f, n) => (
        <span key={f.id}>
          {n > 0 && <span className="muted"> / </span>}
          {n === trail.length - 1 ? (
            <strong aria-current="location">{f.name}</strong>
          ) : (
            <button type="button" className="link-button" onClick={() => onOpen(f.id)}>
              {f.name}
            </button>
          )}
        </span>
      ))}
    </nav>
  );
}

export const FolderIcon = () => (
  <svg className="folder-icon" viewBox="0 0 24 24" aria-hidden="true">
    <path d="M3 6.5A1.5 1.5 0 0 1 4.5 5h4.3l2 2.2h8.7A1.5 1.5 0 0 1 21 8.7v8.8a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 17.5z" />
  </svg>
);

// A task's folder as chosen in a form: an approved folder, one inside it, and perhaps a new one to make in that.
export type FolderChoice = { location_id: string; folder_id: string | null; new_folder: string | null };
export const chooseFolder = (taskId: string, choice: FolderChoice) => callDesigns<{ path: string }>({ action: "choose", task_id: taskId, ...choice });

// Why the new folder's name wouldn't be taken, so a form can say so before anything is saved.
export const folderProblem = (choice: FolderChoice | null) => (!choice || choice.new_folder === null ? null : pathProblem(choice.new_folder));

// Choosing where a design task's files go, among the folders approved for its Designer.
export function FolderPick({
  designer,
  title,
  onChange,
}: {
  designer: { id: string; name: string };
  // The task's title, for a new folder's name.
  title: string;
  onChange: (choice: FolderChoice | null) => void;
}) {
  const { role } = useSignedIn();
  const all = useDesignLocations();
  const places = (all.data ?? []).filter((l) => l.designer_id === designer.id && !l.removed_at);
  const [chosen, setChosen] = useState<string | null>(null);
  const [folderId, setFolderId] = useState<string | null>(null);
  const [making, setMaking] = useState(true);
  const [typed, setTyped] = useState<string | null>(null);
  const [approving, setApproving] = useState(false);
  // The only one there is needs no choosing.
  const location = places.find((l) => l.id === chosen) ?? (places.length === 1 ? places[0] : undefined);
  const inside = useQuery({
    queryKey: ["designLocations", "pick", location?.id, folderId],
    enabled: Boolean(location),
    queryFn: () => callDesigns<Picking>({ action: "pick", location_id: location!.id, ...(folderId ? { folder_id: folderId } : {}) }),
    placeholderData: (before) => before,
  });
  const name = typed ?? folderNameFrom(title);
  const here = inside.data?.trail.at(-1)?.name;

  // Tells the form whenever the choice becomes another one: as text, so the same choice isn't told again.
  const choice: FolderChoice | null = location ? { location_id: location.id, folder_id: folderId, new_folder: making ? name.trim() : null } : null;
  const said = JSON.stringify(choice);
  // An empty name is only a problem once it's saved: the title may still be on its way.
  const problem = name.trim() ? folderProblem(choice) : null;
  const parts = foldersInPath(name);
  useEffect(() => onChange(JSON.parse(said) as FolderChoice | null), [said, onChange]);

  let body: ReactNode;
  if (all.isPending) body = <p className="muted small">Loading the approved folders…</p>;
  else if (all.isError) body = <p className="error-text">Couldn&apos;t load the approved folders. The task can still be saved without one.</p>;
  else if (!places.length)
    body =
      role === "admin" ? (
        <p className="small">
          {designer.name} has no approved folder yet.{" "}
          <button type="button" className="link-button" onClick={() => setApproving(true)}>
            Approve one
          </button>
        </p>
      ) : (
        <p className="small">
          {role === "designer" ? "You have no approved folder yet: ask an admin to approve one." : "Ask an admin to approve a folder for this Designer first."} The task can be saved
          without one meanwhile.
        </p>
      );
  else
    body = (
      <>
        <select
          aria-label="Approved folder"
          required
          value={location?.id ?? ""}
          onChange={(e) => {
            setChosen(e.target.value);
            setFolderId(null);
          }}
        >
          <option value="" disabled>
            Choose a folder
          </option>
          {places.map((l) => (
            <option key={l.id} value={l.id}>
              {showPath(l.path)}
            </option>
          ))}
        </select>
        {location &&
          (inside.isError ? (
            <p className="error-text">
              Couldn&apos;t open the folder: {inside.error.message}{" "}
              <button type="button" className="link-button" onClick={() => void inside.refetch()}>
                Try again
              </button>
            </p>
          ) : (
            <>
              <FolderBrowser trail={inside.data?.trail ?? []} folders={inside.data?.folders ?? []} busy={inside.isFetching} onOpen={setFolderId} />
              <label className="check-line">
                <input type="checkbox" checked={making} onChange={(e) => setMaking(e.target.checked)} /> Make a new folder for this task in {here ?? "it"}
              </label>
              {making ? (
                <>
                  <input
                    aria-label="New folder's name"
                    aria-invalid={Boolean(problem)}
                    value={name}
                    maxLength={300}
                    placeholder="e.g. LANAKILA/2027_1_LANAKILA"
                    onChange={(e) => setTyped(e.target.value)}
                  />
                  {problem ? (
                    <p className="error-text small" role="alert">
                      {problem}
                    </p>
                  ) : (
                    inside.data &&
                    parts.length > 0 && (
                      <p className="muted small">
                        The design goes in <strong>{showPath([location.path, ...inside.data.trail.slice(1).map((f) => f.name), ...parts].join("/"))}</strong>.{" "}
                        {parts.length === 1
                          ? "For a folder inside a folder, put / between their names."
                          : inside.data.folders.some((f) => f.name.toLowerCase() === parts[0].toLowerCase())
                            ? `${parts[0]} is already there, so it's used.`
                            : `${parts[0]} is new.`}
                      </p>
                    )
                  )}
                </>
              ) : (
                <p className="muted small">The versions, V1, V2…, go straight in {here ?? "this folder"}.</p>
              )}
            </>
          ))}
      </>
    );
  return (
    <div className="folder-pick">
      <span className="field-label">Design folder</span>
      {body}
      {approving && <DesignLocationsDialog designer={designer} onClose={() => setApproving(false)} />}
    </div>
  );
}
