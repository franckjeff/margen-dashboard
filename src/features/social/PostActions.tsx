import { useState } from "react";
import { Link, useNavigate } from "react-router";
import { useConfirm } from "../../components/Confirm";
import { Dialog } from "../../components/Dialog";
import { useNotice } from "../../components/Notice";
import { FormButtons, Needed, Optional } from "../../components/ui";
import { plural } from "../../lib/format";
import { downloadLink } from "../../lib/pictures";
import { messageOf } from "../../lib/supabase";
import { MAX_OPTIONS, notReady, pastedText, undecided } from "./social";
import { useSocialAccess, useSocialActions } from "./socialActions";
import { POST_STATUSES } from "../../lib/constants";
import type { SocialPost } from "../../data/queries";

const TONES: Record<string, string> = {
  draft: "tone-muted",
  pending: "tone-yellow",
  changes_requested: "tone-orange",
  approved: "tone-success",
  scheduled: "tone-success",
  posted: "tone-accent",
  not_selected: "tone-muted",
};
export const PostStatus = ({ status }: { status: string }) => <span className={`status ${TONES[status]}`}>{POST_STATUSES[status] ?? status}</span>;

// Thumbs up and down: one each, the same again takes it back. Who reacted shows on hover and to screen readers.
export function Reactions({ post }: { post: SocialPost }) {
  const { canEdit, userId } = useSocialAccess();
  const { react } = useSocialActions();
  const mine = post.reactions.find((r) => r.user_id === userId)?.reaction;
  return (
    <span className="reactions">
      {(["up", "down"] as const).map((r) => {
        const who = post.reactions.filter((x) => x.reaction === r).map((x) => x.user_name ?? "Someone");
        return (
          <button
            key={r}
            type="button"
            className="small"
            aria-pressed={mine === r}
            aria-label={`Thumbs ${r}: ${who.length ? who.join(", ") : "nobody yet"}`}
            title={who.join(", ") || undefined}
            disabled={!canEdit || react.isPending}
            onClick={() => react.mutate({ post, reaction: mine === r ? null : r })}
          >
            <span aria-hidden="true">{r === "up" ? "👍" : "👎"}</span> {who.length}
          </button>
        );
      })}
    </span>
  );
}

// "Ask for changes" and its comment, saved together.
export function AskForChanges({ post }: { post: SocialPost }) {
  const { move } = useSocialActions();
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState("");
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>
        Ask for changes
      </button>
      {open && (
        <Dialog title={`Ask for changes to "${post.title}"`} onClose={() => setOpen(false)}>
          <form
            className="stack"
            onSubmit={(e) => {
              e.preventDefault();
              if (note.trim()) move.mutate({ post, status: "changes_requested", note: note.trim() }, { onSuccess: () => setOpen(false) });
            }}
          >
            <label>
              <Needed>What should change?</Needed>
              <textarea required rows={4} data-autofocus value={note} onChange={(e) => setNote(e.target.value)} />
            </label>
            <FormButtons label="Send" cancel={() => setOpen(false)} busy={move.isPending} disabled={!note.trim()} />
          </form>
        </Dialog>
      )}
    </>
  );
}

function MarkPosted({ post }: { post: SocialPost }) {
  const { move } = useSocialActions();
  const [open, setOpen] = useState(false);
  const [link, setLink] = useState("");
  return (
    <>
      <button type="button" className="primary" onClick={() => setOpen(true)}>
        Mark posted
      </button>
      {open && (
        <Dialog title={`Mark "${post.title}" as posted`} onClose={() => setOpen(false)}>
          <form
            className="stack"
            onSubmit={(e) => {
              e.preventDefault();
              move.mutate({ post, status: "posted", link: link.trim() }, { onSuccess: () => setOpen(false) });
            }}
          >
            <p>It can&apos;t be changed after that.</p>
            <label>
              <Optional>Instagram link</Optional>
              <input type="url" pattern="https://\S+" title="A web address starting with https://" data-autofocus value={link} onChange={(e) => setLink(e.target.value)} placeholder="https://www.instagram.com/p/…" />
            </label>
            <FormButtons label="Mark posted" cancel={() => setOpen(false)} busy={move.isPending} />
          </form>
        </Dialog>
      )}
    </>
  );
}

// Chooses these options of a slot, after saying what happens to the others.
export function useChoose() {
  const ask = useConfirm();
  const { choose } = useSocialActions();
  return {
    busy: choose.isPending,
    choose: async (winners: SocialPost[]) => {
      const others = winners[0].slot.posts.filter((p) => !winners.includes(p) && (undecided(p.status) || p.status === "approved"));
      const names = (list: SocialPost[]) => list.map((p) => `${p.option}: ${p.title}`).join("\n");
      if (await ask(`Choose option ${winners.map((w) => w.option).join(" and ")}?\n\nWill be approved:\n${names(winners)}${others.length ? `\n\nWill be marked Not selected, but kept:\n${names(others)}` : ""}`))
        choose.mutate(winners);
    },
  };
}

// The buttons that move a post on, for what this user may do.
export function PostMoves({ post }: { post: SocialPost }) {
  const { canEdit, canDecide } = useSocialAccess();
  const { move, busy } = useSocialActions();
  const { choose } = useChoose();
  if (!canEdit) return null;
  const problem = notReady(post);
  const several = post.slot.posts.some((p) => p.id !== post.id && undecided(p.status));
  const to = (status: string, label: string, primary = false) => (
    <button type="button" className={primary ? "primary" : undefined} disabled={busy} onClick={() => move.mutate({ post, status })}>
      {label}
    </button>
  );
  return (
    <>
      {["draft", "changes_requested"].includes(post.status) &&
        (problem ? <p className="muted small">Before submitting: {problem}</p> : to("pending", "Submit for approval", true))}
      {post.status === "pending" && !canDecide && <p className="muted small">Waiting for an admin to approve it.</p>}
      {post.status === "pending" && canDecide && (
        <>
          {problem ? (
            <p className="muted small">Before approving: {problem}</p>
          ) : several ? (
            <button type="button" className="primary" disabled={busy} onClick={() => void choose([post])}>
              Choose option {post.option}
            </button>
          ) : (
            to("approved", "Approve", true)
          )}
          <AskForChanges post={post} />
        </>
      )}
      {post.status === "approved" && to("scheduled", "Mark scheduled")}
      {post.status === "scheduled" && to("approved", "Not scheduled")}
      {["approved", "scheduled"].includes(post.status) && <MarkPosted post={post} />}
      {post.status === "not_selected" && to("draft", "Bring back to draft")}
    </>
  );
}

// Copy caption and Download, for posting by hand.
export function PostingTools({ post }: { post: SocialPost }) {
  const { notify } = useNotice();
  const [getting, setGetting] = useState(false);
  const text = pastedText(post);
  return (
    <>
      {text && (
        <button
          type="button"
          onClick={() =>
            navigator.clipboard.writeText(text).then(
              () => notify("success", "Copied the caption, hashtags and tags."),
              () => notify("error", "Your browser didn't allow copying. Select the caption and copy it instead."),
            )
          }
        >
          Copy caption
        </button>
      )}
      {post.files.length > 0 && (
        <button
          type="button"
          disabled={getting}
          onClick={async () => {
            setGetting(true);
            try {
              for (const f of post.files) {
                const a = document.createElement("a");
                a.href = await downloadLink(f.id);
                a.click();
                // Browsers drop downloads started too close together.
                await new Promise((done) => setTimeout(done, 400));
              }
            } catch (error) {
              notify("error", `Couldn't download: ${messageOf(error)}`);
            } finally {
              setGetting(false);
            }
          }}
        >
          {getting ? "Downloading…" : `Download ${plural(post.files.length, "picture")}`}
        </button>
      )}
    </>
  );
}

// Edit, another option, a copy, and delete.
export function PostTools({ post }: { post: SocialPost }) {
  const { canEdit } = useSocialAccess();
  const { copy, remove, busy } = useSocialActions();
  const navigate = useNavigate();
  const ask = useConfirm();
  const { notify } = useNotice();
  if (!canEdit) return null;
  const open = (asOption: boolean) =>
    copy.mutate(
      { post, asOption },
      {
        onSuccess: (result) => {
          const { id, problem } = result as { id: string; problem: string | null };
          notify(problem ? "error" : "success", problem ?? (asOption ? "Option added. Change what makes it different." : "Copied. Change its date and what's new."), { keep: true });
          navigate(`/social/${id}/edit`);
        },
      },
    );
  return (
    <>
      {post.status !== "posted" && (
        <Link to={`/social/${post.id}/edit`} className="button">
          Edit
        </Link>
      )}
      {post.slot.posts.length < MAX_OPTIONS && (
        <button type="button" disabled={busy} onClick={() => open(true)}>
          Add an option
        </button>
      )}
      <button type="button" disabled={busy} onClick={() => open(false)}>
        {copy.isPending ? "Copying…" : "Duplicate"}
      </button>
      <button
        type="button"
        className="danger"
        disabled={busy}
        onClick={async () => {
          if (await ask(`Delete "${post.title}"? This can't be undone.\n\nIts pictures, notes and history are deleted too.`))
            // Not mutate's onSuccess: this page is gone by then, and it would never run.
            void remove.mutateAsync(post).then(() => navigate("/social"), () => {});
        }}
      >
        Delete
      </button>
    </>
  );
}
