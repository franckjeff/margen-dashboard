import { useQueryClient } from "@tanstack/react-query";
import { useState, type ReactNode } from "react";
import { useSignedIn } from "../../auth/AuthProvider";
import { loadingState } from "../../components/ui";
import { useDbAction } from "../../data/mutations";
import { keys, useDashboardLayout } from "../../data/queries";
import type { Json } from "../../lib/database.types";
import { supabase, unwrap } from "../../lib/supabase";
import { arrange, change, dragTo, isUsual, moveTo, type Block, type Section } from "./layout";

// A Dashboard section, which each user can move, remove and add back.
export type DashboardSection = Section & { render: () => ReactNode };

function useSaveLayout() {
  return useDbAction({
    tables: ["profiles"],
    run: async (layout: Block[] | null) => unwrap(await supabase.rpc("set_my_dashboard_layout", { layout: layout as Json })),
    success: (layout) => (layout ? "Your Dashboard layout is saved." : "Your Dashboard is back to the usual layout."),
    failure: () => "Couldn't save your Dashboard layout",
  });
}

// The Dashboard's sections, arranged the way this user chose, in a wide column and a narrow one on its right. Customize
// lets them drag sections (or move them with the arrows), change their column, remove them and add them back; Done saves
// it on their profile. head: the page's top, given the Customize button. On a phone it's one column, in the saved order.
export function ArrangedDashboard({ sections, head }: { sections: DashboardSection[]; head: (customize: ReactNode) => ReactNode }) {
  const { userId } = useSignedIn();
  const saved = useDashboardLayout(userId);
  const save = useSaveLayout();
  const queryClient = useQueryClient();
  const [draft, setDraft] = useState<Block[] | null>(null);
  const [dragging, setDragging] = useState<string | null>(null);

  const waiting = loadingState([saved]);
  if (waiting && !saved.isError) return <>{head(null)}{waiting}</>;
  const editing = draft !== null;
  const blocks = draft ?? arrange(saved.data, sections);
  const byId = new Map(sections.map((s) => [s.id, s]));
  // Removed sections leave the Dashboard; while customizing they wait under Add a section.
  const shown = blocks.filter((b) => !b.hidden);
  const removed = blocks.filter((b) => b.hidden);
  const columns = [shown.filter((b) => !b.half), shown.filter((b) => b.half)].filter((c) => c.length);
  // One place up or down in its column.
  const moveAlong = (id: string, by: -1 | 1) => {
    const column = columns.find((c) => c.some((b) => b.id === id)) ?? [];
    const other = column[column.findIndex((b) => b.id === id) + by];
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
      {head(
        !editing && (
          <button type="button" className="link-button" disabled={save.isPending} onClick={() => setDraft(blocks)}>
            Customize
          </button>
        ),
      )}
      {editing && (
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
      )}
      <div className={columns.length > 1 ? "dashboard-layout" : "dashboard-layout one"}>
        {columns.map((column) => (
          <div key={column[0].half ? "side" : "main"} className="dash-column">
            {column.map((b, i) => {
              const section = byId.get(b.id)!;
              return (
                <div
                  key={b.id}
                  className={["dash-block", editing && "editing", dragging === b.id && "dragging"].filter(Boolean).join(" ")}
                  style={{ order: shown.indexOf(b) }}
                  onDragOver={(e) => {
                    if (!dragging) return;
                    e.preventDefault();
                    if (dragging !== b.id) setDraft((d) => d && dragTo(d, dragging, b.id));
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
                      <button type="button" className="icon-btn" aria-label={`Move ${section.label} down`} disabled={i === column.length - 1} onClick={() => moveAlong(b.id, 1)}>
                        ↓
                      </button>
                      <button
                        type="button"
                        className="small"
                        aria-pressed={b.half}
                        aria-label={`Right column: ${section.label}`}
                        onClick={() => setDraft(change(blocks, b.id, "half", !b.half))}
                      >
                        Right column
                      </button>
                      <button type="button" className="small" aria-label={`Remove ${section.label}`} onClick={() => setDraft(change(blocks, b.id, "hidden", true))}>
                        Remove
                      </button>
                    </div>
                  )}
                  {/* While arranging, the sections can't be clicked or typed in. */}
                  <div className="dash-block-body" inert={editing}>
                    {section.render()}
                  </div>
                </div>
              );
            })}
          </div>
        ))}
        {!editing && shown.length === 0 && <p className="empty">Every section is removed. Click Customize to add some back.</p>}
      </div>
    </>
  );
}
