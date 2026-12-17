import { useQueryClient } from "@tanstack/react-query";
import { useState, type ReactNode } from "react";
import { useSignedIn } from "../../auth/AuthProvider";
import { loadingState } from "../../components/ui";
import { useDbAction } from "../../data/mutations";
import { keys, useDashboardLayout } from "../../data/queries";
import type { Json } from "../../lib/database.types";
import { supabase, unwrap } from "../../lib/supabase";
import { arrange, arrangeTiles, change, isUsual, moveTile, moveTo, setTiles, type Block, type Section, type Tile } from "./layout";

// A Dashboard section, a widget each user can move, remove and add back. render gets this user's block (for a
// section made of tiles, their order). tiles: for such a section, the tiles this role has, which Customize moves,
// removes and adds back one by one.
export type DashboardSection = Section & { render: (block?: Block) => ReactNode; tiles?: (role: string) => { id: string; label: string }[] };

function useSaveLayout() {
  return useDbAction({
    tables: ["profiles"],
    run: async (layout: Block[] | null) => unwrap(await supabase.rpc("set_my_dashboard_layout", { layout: layout as Json })),
    success: (layout) => (layout ? "Your Dashboard layout is saved." : "Your Dashboard is back to the usual layout."),
    failure: () => "Couldn't save your Dashboard layout",
  });
}

// The Dashboard's sections, arranged the way this user chose. Customize lets them drag sections (or move them
// with the arrows), remove them and add them back, set them to full or half width, and arrange the tiles inside
// Counts; Done saves it on their profile.
export function ArrangedDashboard({ sections }: { sections: DashboardSection[] }) {
  const { userId, role } = useSignedIn();
  const saved = useDashboardLayout(userId);
  const save = useSaveLayout();
  const queryClient = useQueryClient();
  const [draft, setDraft] = useState<Block[] | null>(null);
  const [dragging, setDragging] = useState<string | null>(null);

  const waiting = loadingState([saved]);
  if (waiting && !saved.isError) return waiting;
  const editing = draft !== null;
  const blocks = draft ?? arrange(saved.data, sections);
  const byId = new Map(sections.map((s) => [s.id, s]));
  // Removed sections leave the Dashboard; while customizing they wait under Add a section.
  const shown = blocks.filter((b) => !b.hidden);
  const removed = blocks.filter((b) => b.hidden);
  // One place up or down among the sections on the Dashboard.
  const moveAlong = (id: string, by: -1 | 1) => {
    const at = shown.findIndex((b) => b.id === id);
    const other = shown[at + by];
    if (other) setDraft(moveTo(blocks, id, other.id));
  };

  const finish = () => {
    const layout = isUsual(blocks, sections) ? null : blocks;
    // Shown at once; put back from the database if saving fails.
    queryClient.setQueryData(keys.dashboardLayout(userId), layout);
    save.mutate(layout, { onError: () => queryClient.invalidateQueries({ queryKey: keys.dashboardLayout(userId) }) });
    setDraft(null);
  };

  return (
    <>
      {editing ? (
        <div className="dashboard-tools editing" role="region" aria-label="Customize your Dashboard">
          <p>
            <strong>Customize your Dashboard.</strong> Drag a section by its bar, or use the arrows. Remove the ones you don&apos;t
            need and add them back under Add a section. Only you see your layout.
          </p>
          {removed.length > 0 && (
            <div className="dashboard-add" role="group" aria-label="Add a section">
              <span className="muted small">Add a section:</span>
              {removed.map((b) => (
                <button key={b.id} type="button" className="small" aria-label={`Add ${byId.get(b.id)!.label}`} onClick={() => setDraft(change(blocks, b.id, "hidden", false))}>
                  + {byId.get(b.id)!.label}
                </button>
              ))}
            </div>
          )}
          <div className="dashboard-tools-buttons">
            <button type="button" onClick={() => setDraft(arrange(null, sections))}>
              Reset to usual
            </button>
            <button type="button" onClick={() => setDraft(null)}>
              Cancel
            </button>
            <button type="button" className="primary" onClick={finish}>
              Done
            </button>
          </div>
        </div>
      ) : (
        <div className="dashboard-tools">
          <button type="button" className="small" disabled={save.isPending} onClick={() => setDraft(blocks)}>
            Customize
          </button>
        </div>
      )}
      <div className={editing ? "dashboard-layout editing" : "dashboard-layout"}>
        {shown.map((b, i) => {
          const section = byId.get(b.id)!;
          const classes = ["dash-block", b.half && "half", editing && "editing", dragging === b.id && "dragging"];
          const tileOptions = section.tiles?.(role);
          return (
            <div
              key={b.id}
              className={classes.filter(Boolean).join(" ")}
              onDragOver={(e) => {
                if (!dragging) return;
                e.preventDefault();
                if (dragging !== b.id) setDraft((d) => d && moveTo(d, dragging, b.id));
              }}
              onDrop={(e) => e.preventDefault()}
            >
              {editing && (
                <div
                  className="dash-block-bar"
                  draggable
                  onDragStart={(e) => {
                    e.dataTransfer.effectAllowed = "move";
                    e.dataTransfer.setData("text/plain", b.id);
                    setDragging(b.id);
                  }}
                  onDragEnd={() => setDragging(null)}
                >
                  <span className="dash-block-handle" aria-hidden="true">
                    ⠿
                  </span>
                  <strong className="dash-block-label">{section.label}</strong>
                  <button type="button" className="icon-btn" aria-label={`Move ${section.label} up`} disabled={i === 0} onClick={() => moveAlong(b.id, -1)}>
                    ↑
                  </button>
                  <button
                    type="button"
                    className="icon-btn"
                    aria-label={`Move ${section.label} down`}
                    disabled={i === shown.length - 1}
                    onClick={() => moveAlong(b.id, 1)}
                  >
                    ↓
                  </button>
                  <button
                    type="button"
                    className="small"
                    aria-pressed={Boolean(b.half)}
                    aria-label={`Half width: ${section.label}`}
                    onClick={() => setDraft(change(blocks, b.id, "half", !b.half))}
                  >
                    Half width
                  </button>
                  <button type="button" className="small" aria-label={`Remove ${section.label}`} onClick={() => setDraft(change(blocks, b.id, "hidden", true))}>
                    Remove
                  </button>
                </div>
              )}
              {editing && tileOptions && (
                <TileEditor
                  options={tileOptions}
                  tiles={arrangeTiles(b.tiles, tileOptions.map((t) => t.id))}
                  onChange={(tiles) => setDraft(setTiles(blocks, b.id, tiles, tileOptions.map((t) => t.id)))}
                />
              )}
              {/* While arranging, the sections can't be clicked or typed in. */}
              {!(editing && tileOptions) && (
                <div className="dash-block-body" inert={editing}>
                  {section.render(b)}
                </div>
              )}
            </div>
          );
        })}
        {!editing && shown.length === 0 && <p className="empty">Every section is removed. Click Customize to add some back.</p>}
      </div>
    </>
  );
}

// The tiles of a section such as Counts, while customizing: each one dragged, or moved with the arrows, on its own,
// removed with ×, and added back below.
function TileEditor({ options, tiles, onChange }: { options: { id: string; label: string }[]; tiles: Tile[]; onChange: (tiles: Tile[]) => void }) {
  const [dragging, setDragging] = useState<string | null>(null);
  const label = (id: string) => options.find((o) => o.id === id)?.label ?? id;
  const shown = tiles.filter((t) => !t.removed);
  const removed = tiles.filter((t) => t.removed);
  const set = (id: string, on: boolean) => onChange(tiles.map((t) => (t.id === id ? { ...t, removed: on } : t)));
  const along = (id: string, by: -1 | 1) => {
    const other = shown[shown.findIndex((t) => t.id === id) + by];
    if (other) onChange(moveTile(tiles, id, other.id));
  };
  return (
    <div className="tile-editor">
      <ul className="stats" aria-label="Counters">
        {shown.map((t, i) => (
          <li
            key={t.id}
            className={dragging === t.id ? "card stat tile-edit dragging" : "card stat tile-edit"}
            draggable
            onDragStart={(e) => {
              e.stopPropagation();
              e.dataTransfer.effectAllowed = "move";
              e.dataTransfer.setData("text/plain", t.id);
              setDragging(t.id);
            }}
            onDragEnd={() => setDragging(null)}
            onDragOver={(e) => {
              if (!dragging) return;
              e.preventDefault();
              e.stopPropagation();
              if (dragging !== t.id) onChange(moveTile(tiles, dragging, t.id));
            }}
            onDrop={(e) => e.preventDefault()}
          >
            <span className="stat-label">
              <span className="dash-block-handle" aria-hidden="true">
                ⠿
              </span>{" "}
              {label(t.id)}
            </span>
            <span className="tile-edit-buttons">
              <button type="button" className="icon-btn" aria-label={`Move ${label(t.id)} left`} disabled={i === 0} onClick={() => along(t.id, -1)}>
                ←
              </button>
              <button type="button" className="icon-btn" aria-label={`Move ${label(t.id)} right`} disabled={i === shown.length - 1} onClick={() => along(t.id, 1)}>
                →
              </button>
              <button type="button" className="icon-btn" aria-label={`Remove ${label(t.id)}`} onClick={() => set(t.id, true)}>
                ×
              </button>
            </span>
          </li>
        ))}
      </ul>
      {removed.length > 0 && (
        <div className="dashboard-add" role="group" aria-label="Add a counter">
          <span className="muted small">Add a counter:</span>
          {removed.map((t) => (
            <button key={t.id} type="button" className="small" aria-label={`Add ${label(t.id)}`} onClick={() => set(t.id, false)}>
              + {label(t.id)}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
