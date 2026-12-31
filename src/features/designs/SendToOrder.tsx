import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Link } from "react-router";
import { useSignedIn } from "../../auth/AuthProvider";
import { Dialog } from "../../components/Dialog";
import { useNotice } from "../../components/Notice";
import { SearchSelect } from "../../components/SearchSelect";
import { useDbAction } from "../../data/mutations";
import { type DesignReview, type Task, useDesignSends, useOrdersForDesigns, useProfile } from "../../data/queries";
import { formatDateTime, plural } from "../../lib/format";
import { messageOf, supabase } from "../../lib/supabase";
import { filesKey } from "../orders/orderFileUpload";
import { type ReviewFile, callDesigns } from "./designApi";

type Sent = { order: string; copied: { id: string; name: string }[]; failed: { id: string; name: string; why: string }[] };
const TABLES = ["design_reviews", "design_sends", "tasks", "orders"] as const;

// On an approved design, for admins: which order it went to, and the button that sends it, in the window below.
export function OrderChoice({ task, review, onSend }: { task: Task; review: DesignReview; onSend: () => void }) {
  const { role, userId } = useSignedIn();
  const admin = role === "admin";
  // The database refuses automation accounts too.
  const automation = useProfile(userId).data?.automation ?? false;
  const sends = useDesignSends(task.id, admin);
  if (!admin || !sends.data) return null;
  const made = sends.data.filter((s) => s.review_id === review.id);
  return (
    <div className="order-choice">
      {made.map((s) => (
        <p key={s.id} className="small">
          {s.order_name ? (
            <>
              {plural(s.files.length, "file")} sent to order {s.order_id ? <Link to={`/customs/${s.order_id}`}>{s.order_name}</Link> : s.order_name}
            </>
          ) : (
            "Not linked to an order"
          )}
          <span className="muted">
            {" "}
            · {s.sent_by_name ?? "MARGEN"}, {formatDateTime(s.sent_at)}
          </span>
        </p>
      ))}
      {!automation && (
        <button type="button" className={made.length ? "small" : "primary"} onClick={onSend}>
          {made.some((s) => s.order_name) ? "Send to an order again" : "Send to an order"}
        </button>
      )}
    </div>
  );
}

// One window for both: approving a version, where an admin also says which order it's for, and sending an approved one
// to an order later (approve is false then).
type Props = { task: Task; review: DesignReview; approve: boolean; files: ReviewFile[] | undefined; changed: string[]; onClose: () => void };
type Where = "order" | "none" | "later";
export function ApproveDialog({ task, review, approve, files, changed, onClose }: Props) {
  const { role, userId } = useSignedIn();
  // Only admins say which order; the database refuses automation accounts.
  const automation = useProfile(userId).data?.automation ?? false;
  const places = role === "admin" && !automation;
  const orders = useOrdersForDesigns(places);
  const sends = useDesignSends(task.id, places);
  const queryClient = useQueryClient();
  const { notify } = useNotice();
  const [note, setNote] = useState("");
  const [where, setWhere] = useState<Where>("order");
  const [picked, setPicked] = useState<string | null>(null);
  const [left, setLeft] = useState<string[]>([]); // the files unticked
  // Saved, though what comes after it wasn't: trying again doesn't approve twice.
  const [approved, setApproved] = useState(!approve);
  const [problem, setProblem] = useState<string | null>(null);
  const [failed, setFailed] = useState<Sent["failed"]>([]);

  const version = review.version_name;
  // A file changed or deleted since it was sent for review isn't what's approved, so it can't go.
  const gone = (id: string) => files?.some((f) => f.id === id && f.sent) === false;
  const chosen = review.files.filter((f) => !left.includes(f.id) && !gone(f.id));
  const order = orders.data?.find((o) => o.id === (picked ?? task.order_id));
  const mine = sends.data?.filter((s) => s.review_id === review.id) ?? [];
  const already = mine.some((s) => s.order_id && s.order_id === order?.id);
  const to = places ? where : "later";
  const sending = to === "order";

  // While it's saved, and the page behind loads again, the window keeps looking as it did when it was submitted: what was
  // just saved would otherwise change it for a few seconds, like a second window.
  const current = { approved, sent: mine.length > 0, already };
  const [submitted, setSubmitted] = useState<typeof current | null>(null);
  const shown = submitted ?? current;

  // What was saved comes back rather than failing whole: the approval stands even when the files couldn't be sent.
  const save = useDbAction({
    tables: [...TABLES],
    run: async (): Promise<{ sent?: Sent; problem?: string }> => {
      if (!approved) {
        const { error } = await supabase.rpc("decide_design_review", { p_review: review.id, p_decision: "approved", p_note: note });
        if (error) throw error;
        setApproved(true);
      }
      try {
        if (sending) return { sent: await callDesigns<Sent>({ action: "to_order", task_id: task.id, order_id: order!.id, file_ids: chosen.map((f) => f.id) }) };
        if (to === "none") {
          const { error } = await supabase.rpc("record_design_send", { p_review: review.id });
          if (error) throw error;
        }
        return {};
      } catch (e) {
        return { problem: messageOf(e) };
      }
    },
    failure: () => `Couldn't approve ${version}`,
    onError: () => setSubmitted(null),
  });

  const submit = () => {
    setProblem(null);
    setSubmitted(current);
    save.mutate(undefined, {
      onSuccess: (data) => {
        const result = data as { sent?: Sent; problem?: string };
        if (sending) void queryClient.invalidateQueries({ queryKey: filesKey(order!.id) });
        if (result.problem || result.sent?.failed.length) setSubmitted(null);
        if (result.problem) return setProblem(result.problem);
        if (result.sent?.failed.length) {
          // Only what failed stays ticked, to try again.
          const missed = result.sent.failed;
          setFailed(missed);
          setLeft(review.files.filter((f) => !missed.some((x) => x.id === f.id)).map((f) => f.id));
          return;
        }
        const said = result.sent
          ? `${plural(result.sent.copied.length, "file")} sent to ${result.sent.order}, in its MARGEN Files.`
          : to === "none"
            ? `${version} isn't for an order.`
            : null;
        notify("success", approve ? `${version} is approved, and the task is done.${said ? ` ${said}` : ""}` : said!);
        onClose();
      },
    });
  };

  const busy = save.isPending;
  const again = problem !== null || failed.length > 0;
  const choice = (value: Where, text: string, hint: string) => (
    <label className="check-line">
      <input type="radio" name="where" value={value} checked={where === value} disabled={busy} onChange={() => setWhere(value)} />
      <span>
        {text}
        <span className="muted small"> · {hint}</span>
      </span>
    </label>
  );

  return (
    <Dialog title={approve ? `Approve ${version}` : `Send ${version} to an order`} onClose={busy ? () => undefined : onClose}>
      <form
        className="stack"
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        {again && (
          <div className="price-warning" role="alert">
            {approve && <strong>{version} is approved. </strong>}
            {problem ?? `${plural(failed.length, "file")} couldn't be sent. Any others are on the order.`}
            {failed.length > 0 && (
              <ul>
                {failed.map((f) => (
                  <li key={f.id}>
                    {f.name}: {f.why}
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
        {!shown.approved && changed.length > 0 && (
          <p className="review-changed">
            <strong>Changed since it was sent:</strong> {changed.join("; ")}. You&apos;re approving what was sent.
          </p>
        )}
        {places && (
          <fieldset className="approve-where">
            <legend className={shown.approved && shown.sent ? "sr-only" : "field-label"}>Which order is it for?</legend>
            {!(shown.approved && shown.sent) && choice("order", "Send it to an order", "copies the files to its MARGEN Files, for its factory and club")}
            {sending && (
              <div className={shown.approved && shown.sent ? "stack" : "approve-order"}>
                {orders.data ? (
                  <SearchSelect
                    name="order"
                    label="Order"
                    emptyLabel="Choose an order"
                    disabled={busy}
                    defaultValue={order?.id ?? ""}
                    options={orders.data.map((o) => ({ value: o.id, label: o.margen_order_id, hint: [o.organization?.name, o.factory?.name].filter(Boolean).join(" · ") || undefined }))}
                    onChange={(value) => {
                      setPicked(value);
                      setFailed([]);
                      setProblem(null);
                    }}
                  />
                ) : (
                  <p className="muted">{orders.isError ? "The orders couldn't be loaded. Close this and try again." : "Loading orders…"}</p>
                )}
                {order && !order.onedrive_folder_id && (
                  <p className="price-warning">
                    {order.margen_order_id} has no OneDrive folder yet.{" "}
                    <Link to={`/customs/${order.id}`} target="_blank">
                      Open the order
                    </Link>{" "}
                    to create it{shown.approved ? "" : ", or choose Decide later to approve now"}.
                  </p>
                )}
                {shown.already && !failed.length && <p className="price-warning">This version has already been sent to {order?.margen_order_id}. Sending it again adds second copies.</p>}
                <div className="send-files" role="group" aria-label="Files to send">
                  {review.files.map((f) => (
                    <label key={f.id} className="check-line">
                      <input
                        type="checkbox"
                        disabled={gone(f.id) || busy}
                        checked={!left.includes(f.id) && !gone(f.id)}
                        onChange={(e) => setLeft(e.target.checked ? left.filter((id) => id !== f.id) : [...left, f.id])}
                      />
                      <span>
                        {f.name}
                        {gone(f.id) && <span className="muted small"> · changed or deleted since it was sent</span>}
                      </span>
                    </label>
                  ))}
                </div>
              </div>
            )}
            {!shown.sent && choice("none", "It isn't for an order", "nothing is sent")}
            {!shown.approved && choice("later", "Decide later", "send it from the task when you know")}
          </fieldset>
        )}
        {!shown.approved && (
          <label>
            <span>
              Note to {task.design?.designer_name ?? "the Designer"} <span className="muted">(optional)</span>
            </span>
            <textarea rows={2} disabled={busy} value={note} onChange={(e) => setNote(e.target.value)} />
          </label>
        )}
        {!shown.approved && <p className="muted small">The task is marked Done, and {task.design?.designer_name ?? "the Designer"} gets an email.</p>}
        <div className="form-actions">
          <button type="submit" className="primary" disabled={busy || (sending && (!order?.onedrive_folder_id || !chosen.length))}>
            {busy
              ? sending && approved
                ? "Sending the files…"
                : approved
                  ? "Saving…"
                  : "Approving…"
              : again
                ? "Try again"
                : approved
                  ? sending
                    ? "Send to order"
                    : "Save"
                  : sending
                    ? "Approve and send"
                    : "Approve"}
          </button>
          <button type="button" disabled={busy} onClick={onClose}>
            {again ? "Close" : "Cancel"}
          </button>
        </div>
      </form>
    </Dialog>
  );
}
