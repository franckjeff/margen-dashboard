import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { useSignedIn } from "../../auth/AuthProvider";
import { Dialog } from "../../components/Dialog";
import { useNotice } from "../../components/Notice";
import { PicturePicker, Thumb } from "../../components/PicturePicker";
import { useDbAction } from "../../data/mutations";
import { type DesignReview, type Task, useDesignReviews, useDesignSends, useProjectPeople } from "../../data/queries";
import { formatDateTime, plural } from "../../lib/format";
import { storeTaskPicture } from "../../lib/taskPictures";
import { supabase } from "../../lib/supabase";
import { projectPersonName } from "../projects/projects";
import { FilePreview } from "./FilePreview";
import { ApproveDialog, OrderChoice } from "./SendToOrder";
import { type Overview, type ReviewFile, callDesigns, openDesignFile } from "./designApi";

const REVIEW_TABLES = ["tasks", "design_reviews"] as const;

// Whether the signed-in person may decide on this task's design: its reviewer, or any admin. The database checks too,
// and refuses automation accounts.
export function useDecides(task: Task) {
  const { role, userId } = useSignedIn();
  return role === "admin" || (role === "marketing" && task.design?.reviewer_id === userId);
}

// Sending the latest version for review. missing: why it can't be sent yet, said beside the button.
export function SendForReview({ task, overview, uploading }: { task: Task; overview: Overview; uploading: boolean }) {
  const [open, setOpen] = useState(false);
  const latest = overview.versions?.[0];
  if (!overview.access.can_send) return null;
  const missing = uploading
    ? "Wait until the files have been added."
    : !latest
      ? "Start a version and add your design to it first."
      : latest.status === "approved"
        ? `${latest.name} is approved: start a new version for your changes.`
        : !overview.latest_files?.length
          ? `Add your design to ${latest.name} first.`
          : overview.latest_unchanged
            ? `Update ${latest.name}, or start a new version, first.`
            : null;
  return (
    <div className="send-review">
      <button type="button" className="primary" disabled={Boolean(missing)} aria-describedby={missing ? "send-missing" : undefined} onClick={() => setOpen(true)}>
        Send for review
      </button>
      {missing && (
        <span id="send-missing" className="muted small">
          {missing}
        </span>
      )}
      {open && latest && <SendDialog task={task} overview={overview} version={latest.name} onClose={() => setOpen(false)} />}
    </div>
  );
}

function SendDialog({ task, overview, version, onClose }: { task: Task; overview: Overview; version: string; onClose: () => void }) {
  const reviewer = overview.access.reviewer_name;
  const chooses = !overview.access.reviewer_id;
  const people = useProjectPeople(chooses);
  const admins = (people.data ?? []).filter((p) => p.role === "admin" && !p.automation);
  const [chosen, setChosen] = useState("");
  const [message, setMessage] = useState("");
  const files = overview.latest_files ?? [];
  const send = useDbAction({
    tables: [...REVIEW_TABLES],
    run: () => callDesigns({ action: "send", task_id: task.id, message, ...(chooses ? { reviewer_id: chosen } : {}) }),
    success: () => `${version} is with ${reviewer ?? "the admin you chose"} for review. You'll get an email when they've decided.`,
    failure: () => `Couldn't send ${version}`,
  });
  return (
    <Dialog title={`Send ${version} for review?`} onClose={onClose}>
      <form
        className="stack"
        onSubmit={(e) => {
          e.preventDefault();
          send.mutate(undefined, { onSuccess: onClose });
        }}
      >
        {chooses ? (
          <label>
            Who should review it?
            <select required value={chosen} onChange={(e) => setChosen(e.target.value)}>
              <option value="" disabled>
                {people.isPending ? "Loading…" : "Choose an admin"}
              </option>
              {admins.map((p) => (
                <option key={p.id} value={p.id}>
                  {projectPersonName(p)}
                </option>
              ))}
            </select>
          </label>
        ) : (
          <p>
            <strong>{reviewer}</strong> will review it. The task goes to them, and comes back to you once they&apos;ve decided.
          </p>
        )}
        <div>
          <p className="field-label">{plural(files.length, "file")}</p>
          <ul className="sent-files">
            {files.map((f) => (
              <li key={f}>{f}</li>
            ))}
          </ul>
        </div>
        <label>
          <span>
            Message <span className="muted">(optional)</span>
          </span>
          <textarea rows={3} maxLength={2000} value={message} onChange={(e) => setMessage(e.target.value)} placeholder="Anything they should know or look at" />
        </label>
        <p className="muted small">{version} is then closed until they&apos;ve decided.</p>
        <div className="form-actions">
          <button type="submit" className="primary" disabled={send.isPending}>
            {send.isPending ? "Sending…" : "Send for review"}
          </button>
          <button type="button" onClick={onClose}>
            Cancel
          </button>
        </div>
      </form>
    </Dialog>
  );
}

// A comment without the line the database adds about its pictures, which isn't theirs to edit.
const commentOf = (note: string) => note.replace(/\n\(With \d+ pictures?\.\)$/, "");

// What the reviewer said when they decided, with their pictures. Whoever wrote it can edit it,
// and take its pictures off.
function Said({ review }: { review: DesignReview }) {
  const { userId } = useSignedIn();
  const [editing, setEditing] = useState(false);
  return (
    <>
      {review.note && editing ? (
        <EditComment review={review} note={review.note} onClose={() => setEditing(false)} />
      ) : (
        review.note && (
          <>
            <blockquote className="pre-line">{review.note}</blockquote>
            {(review.note_edited_at || review.decided_by === userId) && (
              <p className="comment-actions muted small">
                {review.note_edited_at && <span>Edited {formatDateTime(review.note_edited_at)}</span>}
                {review.decided_by === userId && (
                  <button type="button" className="link-button small" aria-label={`Edit your comment on ${review.version_name}`} onClick={() => setEditing(true)}>
                    Edit
                  </button>
                )}
              </p>
            )}
          </>
        )
      )}
      {!editing && !!review.pictures?.length && (
        <ul className="picture-thumbs" aria-label={`Pictures of the changes to ${review.version_name}`}>
          {review.pictures.map((p) => (
            <li key={p.id}>
              <Thumb id={p.id} name={p.name} />
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

function EditComment({ review, note, onClose }: { review: DesignReview; note: string; onClose: () => void }) {
  const [text, setText] = useState(() => commentOf(note));
  // Pictures taken off here are only deleted by Save: Cancel keeps them.
  const [removed, setRemoved] = useState<string[]>([]);
  const kept = review.pictures?.filter((p) => !removed.includes(p.id)) ?? [];
  const save = useDbAction({
    tables: ["design_reviews"],
    run: async () => {
      const { error } = await supabase.rpc("edit_design_review_note", { p_review: review.id, p_note: text, p_remove: removed });
      if (error) throw error;
    },
    success: () => `Comment on ${review.version_name} saved.`,
    failure: () => "Couldn't save the comment",
  });
  return (
    <form
      className="stack edit-comment"
      onSubmit={(e) => {
        e.preventDefault();
        save.mutate(undefined, { onSuccess: onClose });
      }}
    >
      <textarea rows={6} required autoFocus aria-label={`Your comment on ${review.version_name}`} disabled={save.isPending} value={text} onChange={(e) => setText(e.target.value)} />
      {kept.length > 0 && (
        <ul className="picture-thumbs" aria-label="Pictures with your comment">
          {kept.map((p) => (
            <li key={p.id}>
              <Thumb id={p.id} name={p.name} />
              <button type="button" className="icon-btn" aria-label={`Remove ${p.name}`} title="Remove" disabled={save.isPending} onClick={() => setRemoved([...removed, p.id])}>
                ×
              </button>
            </li>
          ))}
        </ul>
      )}
      <p className="muted small">
        {removed.length > 0 && `${plural(removed.length, "picture")} will be deleted when you save. `}
        It changes here and in the task&apos;s notes. No new email is sent.
      </p>
      <div className="form-actions">
        <button type="submit" className="primary" disabled={save.isPending || !text.trim() || (text.trim() === commentOf(note) && !removed.length)}>
          {save.isPending ? "Saving…" : "Save"}
        </button>
        <button type="button" disabled={save.isPending} onClick={onClose}>
          Cancel
        </button>
      </div>
    </form>
  );
}

// The latest review and where the design stands. A decision changes the task and its review, which load again one after
// the other. Until they agree, what was there stays: taking it away and putting it back flickers, and closes its windows.
function useReviewNow(task: Task) {
  const reviews = useDesignReviews(task.id);
  const current = { latest: reviews.data?.find((r) => r.status !== "withdrawn"), state: task.design?.state };
  const agree = !current.state || current.latest?.status === current.state;
  const [settled, setSettled] = useState<typeof current | null>(null);
  if (agree && (settled?.latest !== current.latest || settled?.state !== current.state)) setSettled(current);
  return (agree ? current : settled) ?? { latest: undefined, state: undefined };
}

// Approve and Ask for changes, for whoever decides, with their windows. Drawn even when there's nothing to decide, so a
// window stays while what it saved changes the review.
export function ReviewDecision({ task }: { task: Task }) {
  const decides = useDecides(task);
  const overview = useDesignOverview(task).data;
  const { latest, state } = useReviewNow(task);
  const decide = useDecision(task);
  const [approving, setApproving] = useState<DesignReview | null>(null);
  const [asking, setAsking] = useState<DesignReview | null>(null);
  const now = approving && overview?.review?.id === approving.id ? overview.review : null;
  return (
    <>
      {decides && state === "in_review" && latest && (
        <>
          <button type="button" className="primary step-button" onClick={() => setApproving(latest)}>
            Approve {latest.version_name}
          </button>
          <button type="button" onClick={() => setAsking(latest)}>
            Ask for changes
          </button>
        </>
      )}
      {approving && <ApproveDialog task={task} review={approving} approve files={now?.files} changed={now?.changed ?? []} onClose={() => setApproving(null)} />}
      {asking && (
        <ChangesDialog
          task={task}
          review={asking}
          saving={decide.isPending}
          onSave={(note, pictures) => decide.mutate({ review: asking, decision: "changes_requested", note, pictures }, { onSuccess: () => setAsking(null) })}
          onClose={() => setAsking(null)}
        />
      )}
    </>
  );
}

// What was said on the versions sent before the one shown, newest first.
export function EarlierReviews({ task }: { task: Task }) {
  const reviews = useDesignReviews(task.id);
  const { latest, state } = useReviewNow(task);
  const earlier = (reviews.data ?? []).filter((r) => r.status !== "in_review" && !(state && r.id === latest?.id));
  if (!earlier.length) return null;
  const who = (r: DesignReview) =>
    r.status === "withdrawn" ? `taken back by ${r.sent_by_name ?? "the Designer"}` : `${r.decided_by_name ?? "MARGEN"} ${r.status === "approved" ? "approved it" : "asked for changes"}`;
  return (
    <div className="earlier-reviews">
      <h3>Earlier reviews</h3>
      <ol>
        {earlier.map((r) => (
          <li key={r.id}>
            <p>
              <strong>{r.version_name}</strong>, {who(r)}
            </p>
            <p className="muted small">{formatDateTime(r.decided_at ?? r.sent_at)}</p>
            <Said review={r} />
          </li>
        ))}
      </ol>
    </div>
  );
}

// The version being reviewed, or the approved one: its files large enough to judge, and the decision.
export function ReviewPanel({ task, overview }: { task: Task; overview: Overview | undefined }) {
  const { role, userId } = useSignedIn();
  const { notify } = useNotice();
  const [large, setLarge] = useState<ReviewFile | null>(null);
  // The window that sends an approved version to an order. It keeps its own review, as the panel's changes.
  const [sending, setSending] = useState<DesignReview | null>(null);
  const decide = useDecision(task);
  // Loaded with the rest, so the order's line doesn't come in after the approval.
  useDesignSends(task.id, role === "admin");
  const { latest, state } = useReviewNow(task);
  if (!state || !latest) return null;
  const mine = role === "designer" && task.design?.designer_id === userId;
  const now = overview?.review?.id === latest.id ? overview.review : null;
  const changed = now?.changed ?? [];

  return (
    <div className={`review-panel ${state}`}>
      <h3>
        {latest.version_name} {state === "in_review" ? "is in review" : state === "approved" ? "is approved" : "needs changes"}
      </h3>
      <p className="muted small">
        {state === "in_review"
          ? `Sent by ${latest.sent_by_name ?? "the Designer"} to ${latest.reviewer_name ?? "MARGEN"}, ${formatDateTime(latest.sent_at)}`
          : `${state === "approved" ? "Approved" : "Changes requested"} by ${latest.decided_by_name ?? "MARGEN"}, ${formatDateTime(latest.decided_at ?? latest.sent_at)}`}
      </p>
      {state === "in_review" && latest.message && <blockquote className="pre-line">{latest.message}</blockquote>}
      {state !== "in_review" && <Said review={latest} />}
      {state !== "changes_requested" && (
        <>
          {changed.length > 0 && (
            <p className="review-changed" role="status">
              <strong>Changed since {state === "approved" ? "approval" : "it was sent"}:</strong> {changed.join("; ")}.
            </p>
          )}
          <ul className="review-files">
            {(now?.files ?? latest.files.map((f) => ({ ...f, preview: null, large: null, sent: true }))).map((f) => (
              <li key={f.id}>
                {f.preview ? (
                  <button type="button" className="review-picture" aria-label={`Look at ${f.name}`} onClick={() => setLarge(f)}>
                    <FilePreview className="review-thumb" name={f.name} src={f.preview} />
                  </button>
                ) : (
                  <FilePreview className="review-picture" name={f.name} src={null} />
                )}
                <button type="button" className="link-button small" onClick={() => void openDesignFile(task.id, f.id).catch((e) => notify("error", `Couldn't open ${f.name}: ${(e as Error).message}`))}>
                  {f.name}
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
      <div className="form-actions review-decide">
        <ReviewDecision task={task} />
        {mine && state === "in_review" && (
          <button type="button" disabled={decide.isPending} onClick={() => decide.mutate({ review: latest, decision: "withdrawn", note: "" })}>
            Withdraw
          </button>
        )}
      </div>
      {state === "approved" && <OrderChoice task={task} review={latest} onSend={() => setSending(latest)} />}
      {sending && <ApproveDialog task={task} review={sending} approve={false} files={now?.files} changed={changed} onClose={() => setSending(null)} />}
      {large && (
        <Dialog title={large.name} onClose={() => setLarge(null)}>
          <img className="review-large" src={large.large ?? large.preview ?? ""} alt={large.name} />
        </Dialog>
      )}
    </div>
  );
}

type Decision = "changes_requested" | "withdrawn";
function useDecision(task: Task) {
  return useDbAction({
    tables: [...REVIEW_TABLES],
    run: async ({ review, decision, note, pictures = [] }: { review: DesignReview; decision: Decision; note: string; pictures?: File[] }) => {
      const { error } = pictures.length
        ? await supabase.rpc("ask_design_changes", { p_review: review.id, p_note: note, p_pictures: await Promise.all(pictures.map((f) => storeTaskPicture(f, task.id))) })
        : await supabase.rpc("decide_design_review", { p_review: review.id, p_decision: decision, p_note: note });
      if (error) throw error;
    },
    success: ({ review, decision }) =>
      decision === "withdrawn"
        ? `${review.version_name} is back with you.`
        : `${task.design?.designer_name ?? "The Designer"} has been asked for changes to ${review.version_name}.`,
    failure: ({ review }) => `Couldn't save that for ${review.version_name}`,
  });
}

type ChangesProps = { task: Task; review: DesignReview; saving: boolean; onSave: (note: string, pictures: File[]) => void; onClose: () => void };
function ChangesDialog({ task, review, saving, onSave, onClose }: ChangesProps) {
  const [note, setNote] = useState("");
  const [pictures, setPictures] = useState<File[]>([]);
  return (
    <Dialog title={`Ask for changes to ${review.version_name}`} onClose={onClose}>
      <form
        className="stack"
        onSubmit={(e) => {
          e.preventDefault();
          onSave(note, pictures);
        }}
        // A picture dropped beside the box doesn't open in place of the app.
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => e.preventDefault()}
      >
        <PicturePicker files={pictures} onChange={setPictures} picturesOnly>
          <label>
            <span>What should change?</span>
            <textarea rows={4} required autoFocus value={note} onChange={(e) => setNote(e.target.value)} />
          </label>
        </PicturePicker>
        <p className="muted small">
          The task goes back to {task.design?.designer_name ?? "the Designer"}, who gets an email with your note, sees your screenshots on the task, and
          updates {review.version_name} or makes a new version.
        </p>
        <div className="form-actions">
          <button type="submit" className="primary" disabled={saving || !note.trim()}>
            {saving ? "Saving…" : "Ask for changes"}
          </button>
          <button type="button" onClick={onClose}>
            Cancel
          </button>
        </div>
      </form>
    </Dialog>
  );
}

// An admin finishing a design task that has no approved design.
export function CloseWithoutApproval({ task }: { task: Task }) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const close = useDbAction({
    tables: ["tasks"],
    run: async () => {
      const { error } = await supabase.rpc("close_design_task", { p_task: task.id, p_reason: reason });
      if (error) throw error;
    },
    success: () => `"${task.title}" is done, without an approved design.`,
    failure: () => `Couldn't close "${task.title}"`,
  });
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>
        Close without approval
      </button>
      {open && (
        <Dialog title="Close without an approved design?" onClose={() => setOpen(false)}>
          <form
            className="stack"
            onSubmit={(e) => {
              e.preventDefault();
              close.mutate(undefined, { onSuccess: () => setOpen(false) });
            }}
          >
            <label>
              Why?
              <textarea rows={3} required autoFocus value={reason} onChange={(e) => setReason(e.target.value)} placeholder="It stays in the task's history" />
            </label>
            <div className="form-actions">
              <button type="submit" className="primary" disabled={close.isPending || !reason.trim()}>
                Mark done
              </button>
              <button type="button" onClick={() => setOpen(false)}>
                Cancel
              </button>
            </div>
          </form>
        </Dialog>
      )}
    </>
  );
}

// What the section shows of a design: its folder, versions and the version in review.
export const useDesignOverview = (task: Task) =>
  useQuery({ queryKey: ["designs", task.id, "overview"], queryFn: () => callDesigns<Overview>({ action: "overview", task_id: task.id }) });
