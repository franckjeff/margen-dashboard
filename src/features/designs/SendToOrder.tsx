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
import { supabase } from "../../lib/supabase";
import { filesKey } from "../orders/orderFileUpload";
import { type ReviewFile, callDesigns } from "./designApi";

type Sent = { order: string; copied: { id: string; name: string }[]; failed: { id: string; name: string; why: string }[] };
const TABLES = ["design_sends", "tasks", "orders"] as const;

// On an approved design, for admins: which order it went to, and the button that sends it. The window it opens is
// DesignReview's, as it also opens straight after the approval.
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

type Props = { task: Task; review: DesignReview; files: ReviewFile[] | undefined; onClose: () => void };
export function SendToOrderDialog({ task, review, files, onClose }: Props) {
  const orders = useOrdersForDesigns();
  const sends = useDesignSends(task.id);
  const queryClient = useQueryClient();
  const { notify } = useNotice();
  const [picked, setPicked] = useState<string | null>(null);
  const [left, setLeft] = useState<string[]>([]); // the files unticked
  const [failed, setFailed] = useState<Sent["failed"]>([]);

  // A file changed or deleted since the approval isn't what was approved, so it can't go.
  const gone = (id: string) => files?.some((f) => f.id === id && f.sent) === false;
  const chosen = review.files.filter((f) => !left.includes(f.id) && !gone(f.id));
  const order = orders.data?.find((o) => o.id === (picked ?? task.order_id));
  const already = sends.data?.some((s) => s.review_id === review.id && s.order_id && s.order_id === order?.id);

  const send = useDbAction({
    tables: [...TABLES],
    run: (to: { id: string; name: string }): Promise<Sent> => callDesigns<Sent>({ action: "to_order", task_id: task.id, order_id: to.id, file_ids: chosen.map((f) => f.id) }),
    failure: (to) => `Couldn't send ${review.version_name} to ${to.name}`,
  });
  const unlinked = useDbAction({
    tables: [...TABLES],
    run: async () => {
      const { error } = await supabase.rpc("record_design_send", { p_review: review.id });
      if (error) throw error;
    },
    success: () => `${review.version_name} isn't linked to an order.`,
    failure: () => "Couldn't save that",
  });
  const busy = send.isPending || unlinked.isPending;

  const submit = () => {
    if (!order) return;
    send.mutate(
      { id: order.id, name: order.margen_order_id },
      {
        onSuccess: (data) => {
          const result = data as Sent;
          void queryClient.invalidateQueries({ queryKey: filesKey(order.id) });
          if (!result.failed.length) {
            notify("success", `${plural(result.copied.length, "file")} sent to ${result.order}, in its Artwork folder.`);
            onClose();
            return;
          }
          // Only what failed stays ticked, to try again.
          setFailed(result.failed);
          setLeft(review.files.filter((f) => !result.failed.some((x) => x.id === f.id)).map((f) => f.id));
        },
      },
    );
  };

  return (
    <Dialog title={`Send ${review.version_name} to an order?`} onClose={onClose}>
      <form
        className="stack"
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        {orders.data ? (
          <SearchSelect
            name="order"
            label="Order"
            emptyLabel="Choose an order"
            defaultValue={orders.data.some((o) => o.id === task.order_id) ? task.order_id! : ""}
            options={orders.data.map((o) => ({ value: o.id, label: o.margen_order_id, hint: [o.organization?.name, o.factory?.name].filter(Boolean).join(" · ") || undefined }))}
            onChange={(value) => {
              setPicked(value);
              setFailed([]);
            }}
          />
        ) : (
          <p className="muted">{orders.isError ? "The orders couldn't be loaded. Close this and try again." : "Loading orders…"}</p>
        )}
        {order && !order.onedrive_folder_id && (
          <p className="price-warning">
            {order.margen_order_id} has no OneDrive folder yet. <Link to={`/customs/${order.id}`}>Open the order</Link> to create it, then come back to this task.
          </p>
        )}
        {already && !failed.length && <p className="price-warning">This version has already been sent to {order?.margen_order_id}. Sending it again adds second copies.</p>}
        {failed.length > 0 && (
          <div className="price-warning" role="alert">
            <strong>{plural(failed.length, "file")} couldn&apos;t be sent.</strong> Any others are on the order.
            <ul>
              {failed.map((f) => (
                <li key={f.id}>
                  {f.name}: {f.why}
                </li>
              ))}
            </ul>
          </div>
        )}
        <fieldset className="send-files">
          <legend className="field-label">Files</legend>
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
                {gone(f.id) && <span className="muted small"> · changed or deleted since the approval</span>}
              </span>
            </label>
          ))}
        </fieldset>
        <p className="muted small">Copies go in the order&apos;s MARGEN Files / Artwork folder, where its factory and club can see them. The Designer keeps the originals.</p>
        <div className="form-actions wrap">
          <button type="submit" className="primary" disabled={busy || !order?.onedrive_folder_id || !chosen.length}>
            {send.isPending ? "Sending…" : failed.length ? "Try again" : "Send to order"}
          </button>
          {!sends.data?.some((s) => s.review_id === review.id) && !failed.length && (
            <button type="button" disabled={busy} onClick={() => unlinked.mutate(undefined, { onSuccess: onClose })}>
              Not linked to an order
            </button>
          )}
          <button type="button" disabled={send.isPending} onClick={onClose}>
            {failed.length ? "Close" : "Not now"}
          </button>
        </div>
      </form>
    </Dialog>
  );
}
