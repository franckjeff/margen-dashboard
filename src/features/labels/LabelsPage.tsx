import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useConfirm } from "../../components/Confirm";
import { useNotice } from "../../components/Notice";
import { Count, QueryGate } from "../../components/ui";
import { invalidate } from "../../data/mutations";
import { useLabels, useProjects, useTasks, type Label } from "../../data/queries";
import { plural } from "../../lib/format";
import { messageOf, supabase } from "../../lib/supabase";
import { ColorChoice, LabelLink, type LabelColor } from "./labels";

// Admins rename, recolour and delete labels here. They're made where they're used: in a project's or task's form.
export function LabelsPage() {
  const labels = useLabels();
  const projects = useProjects();
  const tasks = useTasks();
  const uses = (id: string) => ({
    projects: (projects.data ?? []).filter((p) => p.labels.some((l) => l.label_id === id)).length,
    tasks: (tasks.data ?? []).filter((t) => t.labels.some((l) => l.label_id === id)).length,
  });

  return (
    <>
      <div className="page-head">
        <h1>
          Labels <Count n={labels.data?.length ?? 0} />
        </h1>
      </div>
      <p className="muted">
        Coloured tags on projects and tasks, which everyone sees. Make one with New label in a project&apos;s or task&apos;s form; change or delete it
        here.
      </p>
      <QueryGate queries={[labels]}>
        {() =>
          labels.data!.length ? (
            <section className="card section">
              <ul className="people-list">
                {labels.data!.map((l) => (
                  <LabelRow key={l.id} label={l} uses={uses(l.id)} />
                ))}
              </ul>
            </section>
          ) : (
            <section className="card section">
              <p className="empty">No labels yet. Add one from a project&apos;s or task&apos;s form with New label.</p>
            </section>
          )
        }
      </QueryGate>
    </>
  );
}

function LabelRow({ label, uses }: { label: Label; uses: { projects: number; tasks: number } }) {
  const queryClient = useQueryClient();
  const { notify } = useNotice();
  const ask = useConfirm();
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(label.name);
  const [color, setColor] = useState<LabelColor>(label.color as LabelColor);
  const [busy, setBusy] = useState(false);
  const used = [uses.projects > 0 && plural(uses.projects, "project"), uses.tasks > 0 && plural(uses.tasks, "task")].filter(Boolean).join(" and ");

  const save = async () => {
    if (!name.trim()) return notify("error", "Give the label a name.");
    setBusy(true);
    const { error } = await supabase.from("labels").update({ name: name.trim(), color }).eq("id", label.id);
    setBusy(false);
    if (error) return notify("error", error.code === "23505" ? "Another label already has that name." : `Couldn't save the label: ${messageOf(error)}`);
    await invalidate(queryClient, "labels");
    notify("success", `Saved ${name.trim()}.`);
    setEditing(false);
  };
  const remove = async () => {
    if (!(await ask(`Delete the label ${label.name}?${used ? ` It comes off the ${used} that have it.` : ""} This can't be undone.`))) return;
    const { error } = await supabase.from("labels").delete().eq("id", label.id);
    if (error) return notify("error", `Couldn't delete the label: ${messageOf(error)}`);
    await invalidate(queryClient, "labels");
    notify("success", `Deleted ${label.name}.`);
  };

  return (
    <li>
      {editing ? (
        <div className="label-new">
          <input aria-label="Label's name" value={name} maxLength={40} onChange={(e) => setName(e.target.value)} />
          <ColorChoice value={color} onChange={setColor} />
          <button type="button" className="small primary" disabled={busy} onClick={() => void save()}>
            Save
          </button>
          <button
            type="button"
            className="small ghost"
            onClick={() => {
              setEditing(false);
              setName(label.name);
              setColor(label.color as LabelColor);
            }}
          >
            Cancel
          </button>
        </div>
      ) : (
        <>
          <div>
            <LabelLink label={label} />
            <span className="muted small block">{used ? `On ${used}` : "Not used yet"}</span>
          </div>
          <div className="people-badges">
            <button type="button" className="ghost small" onClick={() => setEditing(true)}>
              Edit
            </button>
            <button type="button" className="ghost small" onClick={() => void remove()}>
              Delete
            </button>
          </div>
        </>
      )}
    </li>
  );
}
