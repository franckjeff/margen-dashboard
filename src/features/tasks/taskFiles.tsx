import { type ReactNode, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useSignedIn } from "../../auth/AuthProvider";
import { useConfirm } from "../../components/Confirm";
import { useNotice } from "../../components/Notice";
import { isPicture, refusedMessage, sortOut } from "../../components/PicturePicker";
import { RichText, isHtml, plainToHtml } from "../../components/RichText";
import { useDrop } from "../../components/useDrop";
import { expectRows, invalidate, saveRow, useDbAction } from "../../data/mutations";
import type { Task } from "../../data/queries";
import { plural } from "../../lib/format";
import { BUG_FILE_ACCEPT, BUG_FILE_KINDS, uploadFile } from "../../lib/pictures";
import { messageOf, supabase, unwrap } from "../../lib/supabase";
import { DocumentLink } from "../bugs/BugPictures";

// Pictures and documents on a task (see the files and task_files migrations). Pictures are part of its description's
// text; documents (PDF, Excel, CSV, Word, text) are listed under it. Admins add and remove them; whoever sees the task
// sees them.

export const taskFilesKey = (taskId: string) => ["taskFiles", taskId] as const;

export function useTaskFiles(taskId: string, enabled = true) {
  return useQuery({
    enabled,
    queryKey: taskFilesKey(taskId),
    queryFn: async () =>
      unwrap(
        await supabase.from("files").select("id, name, size_bytes").eq("task_id", taskId).not("content_type", "like", "image/%").order("created_at"),
      ) as { id: string; name: string; size_bytes: number }[],
  });
}

// Stores files on a task: pictures at the end of its description, documents beside it. Gives back the names of those
// that couldn't be stored, with why.
export async function addTaskFiles(taskId: string, files: File[]) {
  const failed: string[] = [];
  const pictures: string[] = [];
  for (const file of files) {
    try {
      const id = await uploadFile(file, { task_id: taskId });
      if (isPicture(file)) pictures.push(id);
    } catch (error) {
      failed.push(`${file.name}: ${messageOf(error)}`);
    }
  }
  if (pictures.length) {
    // The text as it is now, not as this page last read it, so nobody's change is undone.
    const [{ description }] = unwrap(await supabase.from("tasks").select("description").eq("id", taskId)) as { description: string | null }[];
    const text = description ? (isHtml(description) ? description : plainToHtml(description)) : "";
    await saveRow("tasks", { description: text + pictures.map((id) => `<img data-file="${id}">`).join("") }, taskId);
  }
  return failed;
}

// Whether a description needs the page's width: a long one, or one with pictures.
export const isLongDescription = (html: string | null) => Boolean(html && (/<img/i.test(html) || html.replace(/<[^>]*>/g, "").length > 320 || (html.match(/<(li|p|h\d)\b/gi)?.length ?? 0) > 8));

// The task's description, with its documents. Admins add to it by dropping files anywhere on it, or with Add files.
// section: in a card of its own, for a long one; otherwise it's a column of the card at the top.
export function TaskDescription({ task, edit, section }: { task: Task; edit: ReactNode; section: boolean }) {
  const canAdd = useSignedIn().role === "admin";
  const documents = useTaskFiles(task.id).data ?? [];
  const queryClient = useQueryClient();
  const { notify } = useNotice();
  const ask = useConfirm();
  const [busy, setBusy] = useState(false);

  const add = async (chosen: FileList | File[] | null) => {
    const { taken, refused } = sortOut(chosen);
    if (!taken.length) {
      if (refused.length) notify("error", refusedMessage(refused));
      return;
    }
    setBusy(true);
    try {
      const failed = await addTaskFiles(task.id, taken);
      const problems = [failed.length > 0 && `Couldn't add ${failed.join("; ")}`, refusedMessage(refused)].filter(Boolean).join(" ");
      if (problems) notify("error", problems);
      else notify("success", taken.length === 1 ? `${taken[0].name} is added.` : `${plural(taken.length, "file")} are added.`);
    } catch (error) {
      notify("error", `Couldn't add the files: ${messageOf(error)}`);
    } finally {
      setBusy(false);
      await Promise.all([invalidate(queryClient, "tasks"), queryClient.invalidateQueries({ queryKey: taskFilesKey(task.id) })]);
    }
  };
  const remove = useDbAction<{ id: string; name: string }>({
    tables: [],
    run: async ({ id, name }) => {
      expectRows(unwrap(await supabase.from("files").delete().eq("id", id).select("id")), `${name} wasn't removed. You may not have permission.`);
      await queryClient.invalidateQueries({ queryKey: taskFilesKey(task.id) });
    },
    success: ({ name }) => `${name} is removed.`,
    failure: ({ name }) => `Couldn't remove ${name}`,
  });
  const drop = useDrop(canAdd && !busy, (files) => void add(files));

  const Box = section ? "section" : "div";
  return (
    <Box className={`${section ? "card section " : ""}task-description${drop.over ? " drop-over" : ""}`} {...(canAdd ? drop.handlers : {})}>
      <div className={section ? "section-head" : "fact-head"}>
        {section ? <h2>Description</h2> : <h3>Description</h3>}
        {edit}
      </div>
      {task.description ? <RichText value={task.description} /> : <p className="muted">None</p>}
      {documents.length > 0 && (
        <ul className="file-list" aria-label="Files">
          {documents.map((f) => (
            <li key={f.id}>
              <DocumentLink id={f.id} name={f.name} size={f.size_bytes} />
              {canAdd && (
                <button
                  type="button"
                  className="icon-btn"
                  aria-label={`Remove ${f.name}`}
                  disabled={remove.isPending}
                  onClick={async () => (await ask(`Remove ${f.name}?\n\nIt's deleted for good.`)) && remove.mutate(f)}
                >
                  ×
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      {canAdd && (
        <p className="add-files">
          <label className="link-button" title={`${BUG_FILE_KINDS}, 10 MB each`}>
            {busy ? "Adding…" : "Add files"}
            <input
              type="file"
              className="sr-only"
              accept={BUG_FILE_ACCEPT}
              multiple
              disabled={busy}
              onChange={(e) => {
                void add([...(e.target.files ?? [])]);
                e.target.value = "";
              }}
            />
          </label>
          {!busy && <span className="muted small"> or drop them here</span>}
        </p>
      )}
    </Box>
  );
}
