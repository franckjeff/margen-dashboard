import { useQueryClient } from "@tanstack/react-query";
import { useState, type ReactNode } from "react";
import { useSignedIn } from "../../auth/AuthProvider";
import { loadingState } from "../../components/ui";
import { useDbAction } from "../../data/mutations";
import { keys, useDashboardLayout } from "../../data/queries";
import type { Json } from "../../lib/database.types";
import { supabase, unwrap } from "../../lib/supabase";
import { arrange, change, isUsual, moveBy, moveTo, reorder, setTiles, step, type Block, type Section } from "./layout";

// render gets the blocks chosen for a section made of blocks (tiles), named by tileLabels.
export type DashboardSection = Section & { render: (tiles: string[]) => ReactNode; tileLabels?: Record<string, string> };

const same = (t: string) => t;

// While customizing, a section made of blocks lists them to move (drag or arrows) and remove, and offers the others.
function TileEditor({ block, section, edit }: { block: Block; section: DashboardSection; edit: (change: (tiles: string[]) => string[]) => void }) {
  const [dragging, setDragging] = useState<string | null>(null);
  const tiles = block.tiles ?? [];
  const labels = section.tileLabels ?? {};
  const others = (section.tileChoices ?? []).filter((t) => !tiles.includes(t));
  return (
    <div className="tile-editor">
      {tiles.length ? (
        <ol className="tile-list" aria-label={`${section.label} blocks`}>
          {tiles.map((t, i) => (
            <li
              key={t}
              className={dragging === t ? "tile-chip dragging" : "tile-chip"}
              draggable
              onDragStart={(e) => {
                e.stopPropagation();
                e.dataTransfer.effectAllowed = "move";
                e.dataTransfer.setData("text/plain", t);
                setDragging(t);
              }}
              onDragOver={(e) => {
                if (!dragging) return;
                e.preventDefault();
                e.stopPropagation();
                if (dragging !== t) edit((list) => reorder(list, same, dragging, t));
              }}
              onDragEnd={() => setDragging(null)}
            >
              <span className="dash-block-handle" aria-hidden="true">
                ⠿
              </span>
              <span className="tile-chip-label">{labels[t] ?? t}</span>
              <button type="button" className="icon-btn" aria-label={`Move ${labels[t]} back`} disabled={i === 0} onClick={() => edit((list) => step(list, same, t, -1))}>
                ←
              </button>
              <button
                type="button"
                className="icon-btn"
                aria-label={`Move ${labels[t]} forward`}
                disabled={i === tiles.length - 1}
                onClick={() => edit((list) => step(list, same, t, 1))}
              >
                →
              </button>
              <button type="button" className="icon-btn" aria-label={`Remove ${labels[t]}`} onClick={() => edit((list) => list.filter((x) => x !== t))}>
                ×
              </button>
            </li>
          ))}
        </ol>
      ) : (
        <p className="muted">No blocks. Add some below.</p>
      )}
      {others.length > 0 && (
        <label className="inline-select">
          Add a block
          <select value="" onChange={(e) => e.target.value && edit((list) => [...list, e.target.value])}>
            <option value="">Choose…</option>
            {others.map((t) => (
              <option key={t} value={t}>
                {labels[t] ?? t}
              </option>
            ))}
          </select>
        </label>
      )}
    </div>
  );
}

function useSaveLayout() {
  return useDbAction({
    tables: ["profiles"],
    run: async (layout: Block[] | null) => unwrap(await supabase.rpc("set_my_dashboard_layout", { layout: layout as Json })),
    success: (layout) => (layout ? "Your Dashboard layout is saved." : "Your Dashboard is back to the usual layout."),
    failure: () => "Couldn't save your Dashboard layout",
  });
}

// The Dashboard's sections, arranged the way this user chose. Customize lets them drag sections (or move them
// with the arrows), hide them, and set them to full or half width; Done saves it on their profile.
export function ArrangedDashboard({ sections }: { sections: DashboardSection[] }) {
  const { userId } = useSignedIn();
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
  const shown = editing ? blocks : blocks.filter((b) => !b.hidden);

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
            <strong>Customize your Dashboard.</strong> Drag a section by its bar, or use the arrows. Only you see your layout.
          </p>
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
          const classes = ["dash-block", b.half && "half", editing && "editing", b.hidden && "hidden", dragging === b.id && "dragging"];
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
                  <button type="button" className="icon-btn" aria-label={`Move ${section.label} up`} disabled={i === 0} onClick={() => setDraft(moveBy(blocks, b.id, -1))}>
                    ↑
                  </button>
                  <button
                    type="button"
                    className="icon-btn"
                    aria-label={`Move ${section.label} down`}
                    disabled={i === shown.length - 1}
                    onClick={() => setDraft(moveBy(blocks, b.id, 1))}
                  >
                    ↓
                  </button>
                  <button
                    type="button"
                    className="small"
                    aria-pressed={Boolean(b.half)}
                    aria-label={`Half width: ${section.label}`}
                    disabled={b.hidden}
                    onClick={() => setDraft(change(blocks, b.id, "half", !b.half))}
                  >
                    Half width
                  </button>
                  <button
                    type="button"
                    className="small"
                    aria-label={`${b.hidden ? "Show" : "Hide"} ${section.label}`}
                    onClick={() => setDraft(change(blocks, b.id, "hidden", !b.hidden))}
                  >
                    {b.hidden ? "Show" : "Hide"}
                  </button>
                </div>
              )}
              {/* While arranging, the sections can't be clicked or typed in; hidden ones show only their bar, and
                  sections made of blocks list their blocks to change. */}
              {editing && !b.hidden && b.tiles ? (
                <TileEditor block={b} section={section} edit={(edit) => setDraft((d) => d && setTiles(d, b.id, edit))} />
              ) : (
                !(editing && b.hidden) && (
                  <div className="dash-block-body" inert={editing}>
                    {section.render(b.tiles ?? [])}
                  </div>
                )
              )}
            </div>
          );
        })}
        {!editing && shown.length === 0 && <p className="empty">Every section is hidden. Click Customize to show some again.</p>}
      </div>
    </>
  );
}
