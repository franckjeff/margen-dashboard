import { useQueryClient } from "@tanstack/react-query";
import { useState, type ReactNode } from "react";
import { useSignedIn } from "../../auth/AuthProvider";
import { loadingState } from "../../components/ui";
import { useDbAction } from "../../data/mutations";
import { keys, useDashboardLayout } from "../../data/queries";
import type { Json } from "../../lib/database.types";
import { supabase, unwrap } from "../../lib/supabase";
import { arrange, change, isUsual, moveBy, moveTo, type Block, type Section } from "./layout";

export type DashboardSection = Section & { render: () => ReactNode };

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
              {/* While arranging, the sections can't be clicked or typed in; hidden ones show only their bar. */}
              {!(editing && b.hidden) && (
                <div className="dash-block-body" inert={editing}>
                  {section.render()}
                </div>
              )}
            </div>
          );
        })}
        {!editing && shown.length === 0 && <p className="empty">Every section is hidden. Click Customize to show some again.</p>}
      </div>
    </>
  );
}
