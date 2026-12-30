import { useEffect, useState } from "react";
import { Link } from "react-router";
import { useQueryClient } from "@tanstack/react-query";
import { useNotice } from "../../components/Notice";
import { invalidate } from "../../data/mutations";
import { useLabels, type Label } from "../../data/queries";
import { messageOf, supabase } from "../../lib/supabase";
import type { Role } from "../../lib/roles";

// Labels: one shared list of coloured tags for projects and tasks (e.g. "Shoot" in blue), seen by everyone signed in.
// Whoever edits a project or task puts labels on it and can make a new one; admins rename, recolour and delete them on
// the Labels page. The colours are set ones that read well in light and dark mode (styles.css, .label-*); the database
// accepts only these.
export const LABEL_COLORS = {
  gray: "Grey",
  red: "Red",
  orange: "Orange",
  yellow: "Yellow",
  green: "Green",
  teal: "Teal",
  blue: "Blue",
  purple: "Purple",
  pink: "Pink",
  brown: "Brown",
} as const;
export type LabelColor = keyof typeof LABEL_COLORS;

// Admins and Marketing users make new labels.
export const makesLabels = (role: Role | null) => role === "admin" || role === "marketing" || role === "factory";

export const LabelTag = ({ label }: { label: Pick<Label, "name" | "color"> }) => <span className={`label-tag label-${label.color}`}>{label.name}</span>;

// A label that opens its own page, with everything that has it.
export const LabelLink = ({ label }: { label: Pick<Label, "id" | "name" | "color"> }) => (
  <Link to={`/label/${label.id}`} className={`label-tag label-link label-${label.color}`} title={`Everything labelled ${label.name}`}>
    {label.name}
  </Link>
);

// A project's or task's labels, A to Z, as coloured tags; each opens the label's page.
export function LabelTags({ links }: { links: { label_id: string }[] | undefined }) {
  const labels = useLabels();
  const mine = (labels.data ?? []).filter((l) => links?.some((x) => x.label_id === l.id));
  if (!mine.length) return null;
  return (
    <span className="label-tags">
      {mine.map((l) => (
        <LabelLink key={l.id} label={l} />
      ))}
    </span>
  );
}

// The Automation label: on every task an Admin Automation or Marketing Automation account has (the database adds it
// when one is given the task, and takes it off when a person is given it instead). Found by name, like any label.
export const isAutomationLabel = (label: Pick<Label, "name">) => label.name.trim().toLowerCase() === "automation";

// Whether a project or task has the label chosen in a list's filter ("" for any).
export const hasLabel = (links: { label_id: string }[] | undefined, labelId: string) => labelId === "" || Boolean(links?.some((l) => l.label_id === labelId));

// The filter by label on the Projects and Tasks pages: only labels that exist.
export function LabelFilter({ value, onChange }: { value: string; onChange: (id: string) => void }) {
  const labels = useLabels();
  const all = labels.data ?? [];
  // A label deleted since it was chosen: back to all.
  const current = all.some((l) => l.id === value) ? value : "";
  if (!all.length) return null;
  return (
    <select className={current ? "filter on" : "filter"} aria-label="Filter by label" value={current} onChange={(e) => onChange(e.target.value)}>
      <option value="">All labels</option>
      {all.map((l) => (
        <option key={l.id} value={l.id}>
          {l.name}
        </option>
      ))}
    </select>
  );
}

// Sets a saved project's or task's labels to exactly the chosen ones.
export async function saveLabels(kind: "project" | "task", id: string, labelIds: string[]) {
  const { error } = await supabase.rpc("set_labels", {
    project_id: kind === "project" ? id : (null as unknown as string),
    task_id: kind === "task" ? id : (null as unknown as string),
    label_ids: labelIds,
  });
  if (error) throw error;
}

// The chosen label ids, as the picker puts them in its form ("a,b,c").
export const labelIdsFrom = (value: string | undefined) => (value ?? "").split(",").filter(Boolean);

// Choosing a project's or task's labels in its form: the chosen ones as tags (× takes one off), a list of the others,
// and New label to make one with its colour. The chosen ids go in the form as label_ids.
// automation: the task is given to an automation account, so the Automation label is added; it's taken off again when
// the task is given to a person instead (the database does the same when the task is saved).
// designer: the task is given to a Designer, so the Design label is added and can't be taken off while they have it.
// onChosen: told which labels are chosen, each time that changes.
export function LabelPicker({
  initial,
  role,
  automation,
  designer,
  onChosen,
}: {
  initial: { label_id: string }[] | undefined;
  role: Role | null;
  automation?: boolean;
  designer?: boolean;
  onChosen?: (labelIds: string[]) => void;
}) {
  const labels = useLabels();
  const queryClient = useQueryClient();
  const { notify } = useNotice();
  const [chosen, setChosen] = useState<string[]>(() => (initial ?? []).map((l) => l.label_id));
  useEffect(() => onChosen?.(chosen), [chosen, onChosen]);
  const [making, setMaking] = useState(false);
  const [name, setName] = useState("");
  const [color, setColor] = useState<LabelColor>("blue");
  const [busy, setBusy] = useState(false);
  const all = labels.data ?? [];
  const automationId = all.find(isAutomationLabel)?.id;
  // Follows the assignee: set while drawing, when it changes (or once the labels have loaded).
  const [synced, setSynced] = useState<{ automation: boolean | undefined; id: string | undefined }>({ automation, id: undefined });
  if (automationId && (synced.automation !== automation || synced.id !== automationId)) {
    const changed = synced.automation !== automation;
    setSynced({ automation, id: automationId });
    if (automation) setChosen((c) => (c.includes(automationId) ? c : [...c, automationId]));
    else if (changed && synced.automation) setChosen((c) => c.filter((id) => id !== automationId));
  }
  // The same for the Design label. Given to someone else before saving, it comes off again if it was added here by itself.
  const designId = all.find((l) => l.purpose === "design")?.id;
  const [design, setDesign] = useState({ needed: false, addedHere: false });
  if (designId && design.needed !== Boolean(designer)) {
    if (designer) {
      setDesign({ needed: true, addedHere: !chosen.includes(designId) });
      setChosen((c) => (c.includes(designId) ? c : [...c, designId]));
    } else {
      setDesign({ needed: false, addedHere: false });
      if (design.addedHere) setChosen((c) => c.filter((id) => id !== designId));
    }
  }
  const picked = all.filter((l) => chosen.includes(l.id));
  const others = all.filter((l) => !chosen.includes(l.id));

  const make = async () => {
    const wanted = name.trim();
    if (!wanted) return notify("error", "Give the label a name.");
    // The same name in any case is the same label: use it.
    const existing = all.find((l) => l.name.trim().toLowerCase() === wanted.toLowerCase());
    if (existing) {
      setChosen((c) => (c.includes(existing.id) ? c : [...c, existing.id]));
      setName("");
      setMaking(false);
      return;
    }
    setBusy(true);
    const { data, error } = await supabase.from("labels").insert({ name: wanted, color }).select("id").single();
    setBusy(false);
    if (error) return notify("error", `Couldn't make the label: ${messageOf(error)}`);
    await invalidate(queryClient, "labels");
    setChosen((c) => [...c, data.id]);
    setName("");
    setMaking(false);
  };

  return (
    <div className="label-picker">
      <span className="field-label">
        Labels <span className="muted">(optional)</span>
      </span>
      <input type="hidden" name="label_ids" value={chosen.join(",")} />
      <div className="label-picker-row">
        {picked.map((l) => (
          <span key={l.id} className={`label-tag label-${l.color}`} title={designer && l.id === designId ? "A Designer's task always has this label" : undefined}>
            {l.name}
            {!(designer && l.id === designId) && (
              <button type="button" className="label-remove" aria-label={`Take off ${l.name}`} onClick={() => setChosen((c) => c.filter((id) => id !== l.id))}>
                ×
              </button>
            )}
          </span>
        ))}
        {others.length > 0 && (
          <select
            aria-label="Add a label"
            value=""
            onChange={(e) => {
              const id = e.target.value;
              if (id) setChosen((c) => [...c, id]);
            }}
          >
            <option value="">Add a label…</option>
            {others.map((l) => (
              <option key={l.id} value={l.id}>
                {l.name}
              </option>
            ))}
          </select>
        )}
        {makesLabels(role) && !making && (
          <button type="button" className="link-button small" onClick={() => setMaking(true)}>
            New label
          </button>
        )}
      </div>
      {making && (
        <div className="label-new">
          <input
            aria-label="New label's name"
            value={name}
            maxLength={40}
            autoFocus
            placeholder="e.g. Shoot"
            onChange={(e) => setName(e.target.value)}
            onKeyDown={(e) => {
              // Enter makes the label rather than saving the whole form.
              if (e.key === "Enter") {
                e.preventDefault();
                void make();
              }
            }}
          />
          <ColorChoice value={color} onChange={setColor} />
          <button type="button" className="small primary" disabled={busy} onClick={() => void make()}>
            {busy ? "Making…" : "Make label"}
          </button>
          <button type="button" className="small ghost" onClick={() => setMaking(false)}>
            Cancel
          </button>
        </div>
      )}
    </div>
  );
}

// The label colours as round swatches; the chosen one is ringed.
export function ColorChoice({ value, onChange }: { value: LabelColor; onChange: (c: LabelColor) => void }) {
  return (
    <span className="label-colors" role="radiogroup" aria-label="Colour">
      {(Object.keys(LABEL_COLORS) as LabelColor[]).map((c) => (
        <button
          key={c}
          type="button"
          role="radio"
          aria-checked={value === c}
          aria-label={LABEL_COLORS[c]}
          title={LABEL_COLORS[c]}
          className={`label-swatch label-${c}${value === c ? " chosen" : ""}`}
          onClick={() => onChange(c)}
        />
      ))}
    </span>
  );
}
