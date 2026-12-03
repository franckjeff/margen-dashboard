import { useState } from "react";
import { useSignedIn } from "../../auth/AuthProvider";
import { useConfirm } from "../../components/Confirm";
import { expectRows, useDbAction } from "../../data/mutations";
import type { TaskGroup } from "../../data/queries";
import { DbError, isDuplicate, supabase, unwrap } from "../../lib/supabase";

// Task groups: each admin and factory user sorts the tasks they see into groups of their own ("Factory",
// "Products"…). Nobody else sees someone's groups. A task is in at most one of each person's groups.

const NEW = "__new__";

// The group each task is in, for the signed-in user.
export const groupOfTasks = (groups: TaskGroup[]) => new Map(groups.flatMap((g) => g.tasks.map((t) => [t.task_id, g] as const)));

// Puts a task in one of the signed-in user's groups, or takes it out of them (groupId null).
export async function placeTask(userId: string, taskId: string, groupId: string | null) {
  if (groupId) {
    unwrap(await supabase.from("task_group_tasks").upsert({ user_id: userId, task_id: taskId, group_id: groupId }, { onConflict: "user_id,task_id" }));
  } else {
    unwrap(await supabase.from("task_group_tasks").delete().eq("user_id", userId).eq("task_id", taskId));
  }
}

// Adds a group for the signed-in user and returns its id.
export async function addGroup(name: string) {
  return unwrap<{ id: string }>(await supabase.from("task_groups").insert({ name: name.trim() }).select("id").single()).id;
}

// A duplicate name, said plainly; it keeps its database code, so it isn't logged as an app error.
const groupError = (error: unknown) =>
  isDuplicate(error) ? new DbError({ message: "You already have a group with that name.", code: "23505" }) : error;

// The name box for a new group, or a new name for one.
function GroupNameForm({ initial = "", label, busy, onSave, onCancel }: { initial?: string; label: string; busy: boolean; onSave: (name: string) => void; onCancel?: () => void }) {
  const [name, setName] = useState(initial);
  return (
    <form
      className="inline-add group-name-form"
      onSubmit={(e) => {
        e.preventDefault();
        if (name.trim()) onSave(name.trim());
      }}
    >
      <input
        aria-label="Group name"
        value={name}
        maxLength={60}
        autoFocus
        autoComplete="off"
        placeholder="e.g. Factory, Products"
        onChange={(e) => setName(e.target.value)}
        onKeyDown={(e) => e.key === "Escape" && onCancel?.()}
      />
      <button type="submit" className="primary small" disabled={!name.trim() || busy}>
        {label}
      </button>
      {onCancel && (
        <button type="button" className="ghost small" onClick={onCancel}>
          Cancel
        </button>
      )}
    </form>
  );
}

// Which of the signed-in user's groups a task is in, to change it; "New group…" adds one and puts the task in it.
export function GroupSelect({ taskId, title, groups, current }: { taskId: string; title: string; groups: TaskGroup[]; current?: TaskGroup }) {
  const { userId } = useSignedIn();
  const [adding, setAdding] = useState(false);
  const place = useDbAction({
    tables: ["task_group_tasks"],
    run: async ({ groupId, newName }: { groupId: string | null; newName?: string }) =>
      placeTask(userId, taskId, newName ? await addGroup(newName).catch((e: unknown) => Promise.reject(groupError(e))) : groupId),
    success: ({ groupId, newName }) => {
      setAdding(false);
      const name = newName ?? groups.find((g) => g.id === groupId)?.name;
      return name ? `"${title}" is in ${name}.` : `"${title}" is no longer in a group.`;
    },
    failure: () => `Couldn't change the group of "${title}"`,
  });

  if (adding) {
    return <GroupNameForm label="Add group" busy={place.isPending} onSave={(name) => place.mutate({ groupId: null, newName: name })} onCancel={() => setAdding(false)} />;
  }
  return (
    <select
      className="group-select"
      aria-label={`Group of ${title}`}
      value={current?.id ?? ""}
      disabled={place.isPending}
      onChange={(e) => (e.target.value === NEW ? setAdding(true) : place.mutate({ groupId: e.target.value || null }))}
    >
      <option value="">No group</option>
      {groups.map((g) => (
        <option key={g.id} value={g.id}>
          {g.name}
        </option>
      ))}
      <option value={NEW}>New group…</option>
    </select>
  );
}

// The group a new task goes in, in the Add task form: one of the user's groups, or a new one named there.
export function NewTaskGroupField({ groups }: { groups: TaskGroup[] }) {
  const [choice, setChoice] = useState("");
  return (
    <div className="field-row">
      <label>
        <span>
          My group <span className="muted small">(only you see it)</span>
        </span>
        <select name="group_id" value={choice} onChange={(e) => setChoice(e.target.value)}>
          <option value="">No group</option>
          {groups.map((g) => (
            <option key={g.id} value={g.id}>
              {g.name}
            </option>
          ))}
          <option value={NEW}>New group…</option>
        </select>
      </label>
      {choice === NEW && (
        <label>
          New group&apos;s name
          <input name="new_group" maxLength={60} autoComplete="off" required placeholder="e.g. Factory, Products" />
        </label>
      )}
    </div>
  );
}

// Saves the group picked in the Add task form for the new task.
export async function saveNewTaskGroup(userId: string, taskId: string, values: Record<string, string>) {
  const groupId = values.group_id === NEW ? await addGroup(values.new_group).catch((e: unknown) => Promise.reject(groupError(e))) : values.group_id;
  if (groupId) await placeTask(userId, taskId, groupId);
}

// The "Add group" button above the groups, which opens a name box.
export function AddGroup() {
  const [open, setOpen] = useState(false);
  const add = useDbAction({
    tables: ["task_groups"],
    run: (name: string) => addGroup(name).catch((e: unknown) => Promise.reject(groupError(e))),
    success: (name) => {
      setOpen(false);
      return `Added the group ${name}.`;
    },
    failure: () => "Couldn't add the group",
  });
  return open ? (
    <GroupNameForm label="Add group" busy={add.isPending} onSave={(name) => add.mutate(name)} onCancel={() => setOpen(false)} />
  ) : (
    <button type="button" className="small" onClick={() => setOpen(true)}>
      Add group
    </button>
  );
}

// A group's Rename and Delete buttons, beside its heading. Deleting a group keeps its tasks.
export function GroupActions({ group, onRename }: { group: TaskGroup; onRename: (renaming: boolean) => void }) {
  const ask = useConfirm();
  const remove = useDbAction({
    tables: ["task_groups"],
    run: async () =>
      expectRows(unwrap(await supabase.from("task_groups").delete().eq("id", group.id).select("id")), `The group ${group.name} wasn't deleted.`),
    success: () => `Deleted the group ${group.name}. Its tasks are still there.`,
    failure: () => `Couldn't delete the group ${group.name}`,
  });
  return (
    <span className="group-actions">
      <button type="button" className="ghost small" onClick={() => onRename(true)}>
        Rename
      </button>
      <button
        type="button"
        className="ghost small"
        disabled={remove.isPending}
        onClick={async () =>
          (await ask(`Delete the group ${group.name}?${group.tasks.length ? " Its tasks stay, just not in a group." : ""}`)) && remove.mutate()
        }
      >
        Delete
      </button>
    </span>
  );
}

// The name box for renaming a group, in place of its heading.
export function RenameGroup({ group, onDone }: { group: TaskGroup; onDone: () => void }) {
  const rename = useDbAction({
    tables: ["task_groups"],
    run: async (name: string) => {
      const result = await supabase.from("task_groups").update({ name }).eq("id", group.id).select("id");
      if (result.error) throw groupError(new DbError(result.error));
      expectRows(result.data, `The group ${group.name} wasn't renamed.`);
    },
    success: (name) => {
      onDone();
      return `Renamed the group to ${name}.`;
    },
    failure: () => `Couldn't rename the group ${group.name}`,
  });
  return (
    <GroupNameForm
      initial={group.name}
      label="Save"
      busy={rename.isPending}
      onSave={(name) => (name === group.name ? onDone() : rename.mutate(name))}
      onCancel={onDone}
    />
  );
}
