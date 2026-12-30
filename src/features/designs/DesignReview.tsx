import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { useSignedIn } from "../../auth/AuthProvider";
import { Dialog } from "../../components/Dialog";
import { useNotice } from "../../components/Notice";
import { PicturePicker, Thumb } from "../../components/PicturePicker";
import { useDbAction } from "../../data/mutations";
import { type DesignReview, type Task, useDesignReviews, useProjectPeople } from "../../data/queries";
import { formatDateTime, plural } from "../../lib/format";
import { uploadPicture } from "../../lib/pictures";
import { supabase } from "../../lib/supabase";
import { projectPersonName } from "../projects/projects";
import { FilePreview } from "./FilePreview";
import { OrderChoice, SendToOrderDialog } from "./SendToOrder";
import { type Overview, type ReviewFile, callDesigns, openDesignFile } from "./designApi";

const REVIEW_TABLES = ["tasks", "design_reviews"] as const;

// Whether the signed-in person may decide on this task's design: its reviewer, or any admin. The database checks too,
// and refuses automation accounts.
function useDecides(task: Task) {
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

// What the reviewer said when they decided, with their pictures.
function Said({ review }: { review: DesignReview }) {
  return (
    <>
      {review.note && <blockquote className="pre-line">{review.note}</blockquote>}
      {!!review.pictures?.length && (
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

// The version being reviewed, or the approved one: its files large enough to judge, and the decision.
export function ReviewPanel({ task, overview }: { task: Task; overview: Overview | undefined }) {
  const { role, userId } = useSignedIn();
  const reviews = useDesignReviews(task.id);
  const decides = useDecides(task);
  const { notify } = useNotice();
  const [asking, setAsking] = useState<"approved" | "changes_requested" | null>(null);
  const [large, setLarge] = useState<ReviewFile | null>(null);
  const [sending, setSending] = useState(false);
  // Saved from here, not from its window: the panel redraws as the review changes, which would lose the window's closing.
  const decide = useDecision(task);
  const latest = reviews.data?.find((r) => r.status !== "withdrawn");
  const state = task.design?.state;
  if (!state || !latest || latest.status !== state) return null;
  const mine = role === "designer" && task.design?.designer_id === userId;
  const now = overview?.review?.id === latest.id ? overview.review : null;
  const changed = now?.changed ?? [];
  const earlier = reviews.data!.filter((r) => r.status === "changes_requested" && r.id !== latest.id);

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
      {state !== "changes_requested" && earlier.length > 0 && (
        <details className="review-earlier">
          <summary>Changes asked for before ({earlier.length})</summary>
          {earlier.map((r) => (
            <div key={r.id}>
              <p className="field-label">
                On {r.version_name}, {formatDateTime(r.decided_at ?? r.sent_at)}
              </p>
              <Said review={r} />
            </div>
          ))}
        </details>
      )}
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
      {state === "in_review" && (decides || mine) && (
        <div className="form-actions">
          {decides && (
            <>
              <button type="button" className="primary" onClick={() => setAsking("approved")}>
                Approve
              </button>
              <button type="button" onClick={() => setAsking("changes_requested")}>
                Ask for changes
              </button>
            </>
          )}
          {mine && (
            <button type="button" disabled={decide.isPending} onClick={() => decide.mutate({ review: latest, decision: "withdrawn", note: "" })}>
              Withdraw
            </button>
          )}
        </div>
      )}
      {state === "approved" && <OrderChoice task={task} review={latest} onSend={() => setSending(true)} />}
      {sending && state === "approved" && <SendToOrderDialog task={task} review={latest} files={now?.files} onClose={() => setSending(false)} />}
      {asking && (
        <DecisionDialog
          task={task}
          review={latest}
          decision={asking}
          changed={changed}
          saving={decide.isPending}
          onSave={(note, pictures) =>
            decide.mutate({ review: latest, decision: asking, note, pictures }, {
              onSuccess: () => {
                setAsking(null);
                // Straight on to which order it's for, which only admins can say.
                if (asking === "approved" && role === "admin") setSending(true);
              },
            })
          }
          onClose={() => setAsking(null)}
        />
      )}
      {large && (
        <Dialog title={large.name} onClose={() => setLarge(null)}>
          <img className="review-large" src={large.large ?? large.preview ?? ""} alt={large.name} />
        </Dialog>
      )}
    </div>
  );
}

type Decision = "approved" | "changes_requested" | "withdrawn";
// Pictures already stored, so trying again after a failure doesn't store them twice.
const storedPictures = new WeakMap<File, string>();
async function storePicture(file: File, taskId: string) {
  const id = storedPictures.get(file) ?? (await uploadPicture(file, { task_id: taskId }));
  storedPictures.set(file, id);
  return id;
}

function useDecision(task: Task) {
  return useDbAction({
    tables: [...REVIEW_TABLES],
    run: async ({ review, decision, note, pictures = [] }: { review: DesignReview; decision: Decision; note: string; pictures?: File[] }) => {
      const { error } = pictures.length
        ? await supabase.rpc("ask_design_changes", { p_review: review.id, p_note: note, p_pictures: await Promise.all(pictures.map((f) => storePicture(f, task.id))) })
        : await supabase.rpc("decide_design_review", { p_review: review.id, p_decision: decision, p_note: note });
      if (error) throw error;
    },
    success: ({ review, decision }) =>
      decision === "approved"
        ? `${review.version_name} is approved, and the task is done.`
        : decision === "withdrawn"
          ? `${review.version_name} is back with you.`
          : `${task.design?.designer_name ?? "The Designer"} has been asked for changes to ${review.version_name}.`,
    failure: ({ review }) => `Couldn't save that for ${review.version_name}`,
  });
}

type DecisionProps = {
  task: Task;
  review: DesignReview;
  decision: "approved" | "changes_requested";
  changed: string[];
  saving: boolean;
  onSave: (note: string, pictures: File[]) => void;
  onClose: () => void;
};
function DecisionDialog({ task, review, decision, changed, saving, onSave, onClose }: DecisionProps) {
  const [note, setNote] = useState("");
  const [pictures, setPictures] = useState<File[]>([]);
  const approving = decision === "approved";
  const words = (
    <label>
      <span>{approving ? <>Note <span className="muted">(optional)</span></> : "What should change?"}</span>
      <textarea rows={4} required={!approving} autoFocus value={note} onChange={(e) => setNote(e.target.value)} />
    </label>
  );
  return (
    <Dialog title={approving ? `Approve ${review.version_name}?` : `Ask for changes to ${review.version_name}`} onClose={onClose}>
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
        {approving && changed.length > 0 && (
          <p className="review-changed">
            <strong>Changed since it was sent:</strong> {changed.join("; ")}. You&apos;re approving what was sent.
          </p>
        )}
        {approving ? (
          words
        ) : (
          <PicturePicker files={pictures} onChange={setPictures} picturesOnly>
            {words}
          </PicturePicker>
        )}
        <p className="muted small">
          {approving
            ? `The task is marked Done, and ${task.design?.designer_name ?? "the Designer"} gets an email.`
            : `The task goes back to ${task.design?.designer_name ?? "the Designer"}, who gets an email with your note, sees your screenshots on the task, and updates ${review.version_name} or makes a new version.`}
        </p>
        <div className="form-actions">
          <button type="submit" className="primary" disabled={saving || (!approving && !note.trim())}>
            {saving ? "Saving…" : approving ? "Approve" : "Ask for changes"}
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
