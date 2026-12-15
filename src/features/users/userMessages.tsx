import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useSignedIn } from "../../auth/AuthProvider";
import { Dialog } from "../../components/Dialog";
import { Needed, Optional } from "../../components/ui";
import { useDbAction } from "../../data/mutations";
import { keys } from "../../data/queries";
import { formatDate, formatDateTime } from "../../lib/format";
import { formValues } from "../../lib/forms";
import { PRESENCE_EVERY_MS } from "../../lib/presence";
import { supabase, unwrap } from "../../lib/supabase";
import { readViewAs } from "../../lib/viewAs";
import type { Tables } from "../../lib/database.types";

// A message for one person: an admin writes it from Users, and it shows in a blue bar at the top of every page for
// that person until they click Got it, or its Show until date passes. One message per person.
export type UserMessage = Tables<"user_messages">;
export const MESSAGE_MAX = 500;

const today = () => new Date().toLocaleDateString("en-CA");
export const isShowing = (m: Pick<UserMessage, "read_at" | "show_until">) => !m.read_at && (!m.show_until || m.show_until >= today());

// The signed-in person's message, looked at again every minute so one written while they're in the app appears.
function useMyMessage() {
  const { userId } = useSignedIn();
  return useQuery({
    queryKey: keys.myMessage(userId),
    queryFn: async (): Promise<UserMessage | null> => {
      const { data, error } = await supabase.from("user_messages").select("*").eq("user_id", userId).maybeSingle();
      if (error) throw error;
      return data;
    },
    refetchInterval: PRESENCE_EVERY_MS,
  });
}

// The blue bar, above every page, while the signed-in person has a message they haven't closed.
export function MessageBar() {
  const { userId } = useSignedIn();
  const message = useMyMessage().data;
  const queryClient = useQueryClient();
  const viewingAs = Boolean(readViewAs());
  const [closing, setClosing] = useState(false);
  if (!message || !isShowing(message)) return null;
  const gotIt = async () => {
    setClosing(true);
    const { error } = await supabase.rpc("read_my_message");
    setClosing(false);
    if (!error) await queryClient.invalidateQueries({ queryKey: keys.myMessage(userId) });
  };
  return (
    <div className="message-bar" role="status">
      <div className="message-bar-text">
        <p>{message.body}</p>
        <p className="message-bar-from">
          {message.created_by_name ? `From ${message.created_by_name} · ` : ""}
          {formatDate(message.created_at)}
        </p>
      </div>
      <button
        type="button"
        onClick={gotIt}
        disabled={closing || viewingAs}
        title={viewingAs ? "You're viewing as them: only they can close it." : undefined}
      >
        Got it
      </button>
    </div>
  );
}

// Every message, for the Users list (admins only can read others').
export function useUserMessages() {
  const query = useQuery({
    queryKey: keys.userMessages,
    queryFn: async () => unwrap(await supabase.from("user_messages").select("*")),
  });
  return new Map((query.data ?? []).map((m) => [m.user_id, m]));
}

// Under a user on the Users list: whether their message is waiting, read, or past its date.
export function MessageStatus({ message, onOpen }: { message: UserMessage | undefined; onOpen: () => void }) {
  const label = !message ? "Message" : message.read_at ? "Message read" : isShowing(message) ? "Message waiting" : "Message ended";
  const when = !message
    ? undefined
    : message.read_at
      ? `Read ${formatDateTime(message.read_at)}`
      : isShowing(message)
        ? "Not read yet"
        : `Ended ${formatDate(message.show_until!)}, not read`;
  return (
    <button type="button" className="link-button small" onClick={onOpen} title={message ? `${when}: ${message.body}` : undefined}>
      {label}
    </button>
  );
}

// Write, change or remove the message for one or several people.
export function MessageDialog({ people, current, onDone }: { people: { id: string; name: string }[]; current?: UserMessage; onDone: () => void }) {
  const [length, setLength] = useState(current?.body.length ?? 0);
  const who = people.length === 1 ? people[0].name : `${people.length} people`;
  const save = useDbAction({
    tables: ["user_messages"],
    run: async ({ body, show_until }: { body: string; show_until: string | null }) =>
      unwrap(
        await supabase
          .from("user_messages")
          .upsert(people.map((p) => ({ user_id: p.id, body, show_until })), { onConflict: "user_id" })
          .select("user_id"),
      ),
    success: () => `Message saved for ${who}. It shows at the top of their pages until they click Got it.`,
    failure: () => `Couldn't save the message for ${who}`,
  });
  const remove = useDbAction({
    tables: ["user_messages"],
    run: async () =>
      unwrap(
        await supabase
          .from("user_messages")
          .delete()
          .in(
            "user_id",
            people.map((p) => p.id),
          )
          .select("user_id"),
      ),
    success: () => `Message removed for ${who}.`,
    failure: () => `Couldn't remove the message for ${who}`,
  });
  return (
    <Dialog title={`Message for ${who}`} onClose={onDone}>
      <form
        className="stack"
        onSubmit={(event) => {
          const v = formValues(event);
          save.mutate({ body: v.body.trim(), show_until: v.show_until || null }, { onSuccess: onDone });
        }}
      >
        <label>
          <Needed>Message</Needed>
          <textarea
            name="body"
            required
            autoFocus
            rows={4}
            maxLength={MESSAGE_MAX}
            defaultValue={current?.body}
            onChange={(e) => setLength(e.target.value.length)}
          />
          <span className="muted small">
            {length} of {MESSAGE_MAX} characters
          </span>
        </label>
        <label>
          <Optional>Show until</Optional>
          <input type="date" name="show_until" min={today()} defaultValue={current?.show_until ?? ""} />
          <span className="muted small">Leave it empty to show it until they click Got it.</span>
        </label>
        {current?.read_at && <p className="muted small">They read the last one on {formatDateTime(current.read_at)}. Saving shows it again.</p>}
        <div className="form-actions">
          <button type="submit" className="primary" disabled={save.isPending}>
            {save.isPending ? "Saving…" : "Save"}
          </button>
          {(current || people.length > 1) && (
            <button type="button" className="danger" disabled={remove.isPending} onClick={() => remove.mutate(undefined, { onSuccess: onDone })}>
              Remove message
            </button>
          )}
          <button type="button" onClick={onDone}>
            Cancel
          </button>
        </div>
      </form>
    </Dialog>
  );
}
