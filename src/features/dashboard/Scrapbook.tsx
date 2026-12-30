import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Suspense, lazy, useEffect, useRef, useState } from "react";
import { useSignedIn } from "../../auth/AuthProvider";
import { RichText } from "../../components/RichText";
import { loadingState } from "../../components/ui";
import { keys, useScrapbook, type Scrapbook as SavedScrapbook } from "../../data/queries";
import { formatDateTime } from "../../lib/format";
import { DbError, messageOf, supabase } from "../../lib/supabase";

// The formatted text box, loaded only when someone starts editing.
const RichTextEditor = lazy(() => import("../../components/RichTextEditor"));

// How long after the last keystroke the scrapbook saves itself while editing.
const SAVE_DELAY_MS = 1000;

// Whether each person keeps their Scrapbook open on the Dashboard, remembered on that computer.
const openKey = (userId: string) => `margen.scrapbookOpen.${userId}`;
function useRememberedOpen(userId: string) {
  const [open, setOpen] = useState(() => {
    try {
      return localStorage.getItem(openKey(userId)) === "1";
    } catch {
      return false;
    }
  });
  const change = (next: boolean) => {
    setOpen(next);
    try {
      localStorage.setItem(openKey(userId), next ? "1" : "0");
    } catch {
      // Private browsing: it just isn't remembered.
    }
  };
  return [open, change] as const;
}

// The Scrapbook as saved: its text, its time, nothing more. Saving goes through save_scrapbook, which writes the
// Scrapbook this account uses: its own, or, for an automation account, the person's it works for.
async function saveScrapbook(body: string) {
  const { data, error } = await supabase.rpc("save_scrapbook", { body }).single();
  if (error) throw new DbError(error);
  return data;
}

// Each user's own page of ideas on their Dashboard. Nobody else can read it, admins included, except an automation
// account working for them, which shares it. It shows folded and read-only: Expand opens it, and only Edit lets
// anyone change it.
export function Scrapbook() {
  const { userId } = useSignedIn();
  const scrapbook = useScrapbook();
  const [open, setOpen] = useRememberedOpen(userId);
  // While editing: the text as it was when Edit was pressed, which Cancel puts back.
  const [editingFrom, setEditingFrom] = useState<string | null>(null);
  const [starting, setStarting] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const saved = scrapbook.data ?? null;
  const editing = editingFrom !== null;

  const startEditing = async () => {
    setNotice(null);
    setStarting(true);
    // The latest text, in case the person or their automation changed it since the page opened.
    const fresh = await scrapbook.refetch();
    setStarting(false);
    if (fresh.isError) {
      setNotice(`Couldn't open the scrapbook for editing: ${messageOf(fresh.error)}`);
      return;
    }
    setEditingFrom(fresh.data?.body ?? "");
  };

  const status = saved ? `Saved ${formatDateTime(saved.updated_at)}` : "Only you can see your scrapbook.";

  return (
    <section className={`dash-section scrapbook${editing ? " editing" : ""}`}>
      <div className="scrapbook-head">
        <h2>Scrapbook</h2>
        {!editing && (
          <>
            <span className="muted small scrapbook-saved">{status}</span>
            <span className="scrapbook-actions">
              {saved?.body && (
                <button type="button" className="ghost small" aria-expanded={open} onClick={() => setOpen(!open)}>
                  {open ? "Collapse" : "Expand"}
                </button>
              )}
              <button type="button" className="small" disabled={starting} onClick={startEditing}>
                Edit
              </button>
            </span>
          </>
        )}
      </div>
      {notice && <p className="small error-text">{notice}</p>}
      <div className="card dash-pad">
      {loadingState([scrapbook]) ??
        (editing ? (
          <EditSession
            saved={saved}
            from={editingFrom}
            onClose={(message) => {
              setEditingFrom(null);
              setNotice(message ?? null);
            }}
          />
        ) : saved?.body ? (
          <div className={`scrapbook-text${open ? "" : " scrapbook-preview"}`}>
            <RichText value={saved.body} />
          </div>
        ) : (
          <p className="muted small">Nothing here yet. Press Edit to drop in ideas: anything that comes to mind.</p>
        ))}
      </div>
    </section>
  );
}

// One go at editing, from Edit to Done or Cancel. It saves itself as you type, as before; Done saves what's left and
// closes; Cancel puts back the text as it was when Edit was pressed, unless someone else changed it meanwhile.
function EditSession({ saved, from, onClose }: { saved: SavedScrapbook | null; from: string; onClose: (message?: string) => void }) {
  const queryClient = useQueryClient();
  const [text, setText] = useState(from);
  // What this session last saved (or found when it started).
  const [savedText, setSavedText] = useState(from);
  const [savedAt, setSavedAt] = useState(saved?.updated_at ?? null);
  const [closing, setClosing] = useState(false);
  // Once Done or Cancel is pressed, nothing more saves by itself.
  const stopped = useRef(false);
  // The save under way, so Done and Cancel can wait for it.
  const inFlight = useRef<Promise<unknown> | null>(null);
  const { mutateAsync, isPending, isError, error, variables } = useMutation({
    mutationFn: saveScrapbook,
    onSuccess: (row) => {
      setSavedText(row.body);
      setSavedAt(row.updated_at);
      queryClient.setQueryData(keys.scrapbook, row);
    },
  });
  const save = (body: string) => {
    const run = mutateAsync(body);
    inFlight.current = run.catch(() => undefined);
    return run;
  };
  const dirty = text !== savedText;
  // A failed save isn't retried until the text changes again (or the box loses focus).
  const failedNow = isError && variables === text;

  // Saves a moment after typing stops.
  useEffect(() => {
    if (stopped.current || !dirty || isPending || failedNow) return;
    const timer = setTimeout(() => {
      if (!stopped.current) void save(text).catch(() => undefined);
    }, SAVE_DELAY_MS);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [text, dirty, isPending, failedNow]);

  // Warns before closing the tab with words not saved yet.
  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  // Saves straight away when the box loses focus. A ref, as the editor keeps the first handler it's given.
  const onBlur = useRef(() => {});
  useEffect(() => {
    onBlur.current = () => {
      if (!stopped.current && dirty && !isPending) void save(text).catch(() => undefined);
    };
  });

  const done = async () => {
    stopped.current = true;
    setClosing(true);
    await inFlight.current;
    try {
      if (text !== (queryClient.getQueryData<SavedScrapbook | null>(keys.scrapbook)?.body ?? "")) await save(text);
      onClose();
    } catch {
      // The status shows why; the session stays open to try again.
      stopped.current = false;
      setClosing(false);
    }
  };

  const cancel = async () => {
    stopped.current = true;
    setClosing(true);
    await inFlight.current;
    const lastSaved = queryClient.getQueryData<SavedScrapbook | null>(keys.scrapbook)?.body ?? "";
    if (lastSaved === from) return onClose();
    // Something was saved while editing: put the old text back, but only if nobody else changed it meanwhile.
    try {
      const { data, error: readError } = await supabase.from("scrapbooks").select("body, updated_at").maybeSingle();
      if (readError) throw new DbError(readError);
      if ((data?.body ?? "") !== lastSaved) {
        if (data) queryClient.setQueryData(keys.scrapbook, data);
        return onClose("Not undone: the scrapbook was changed elsewhere while you were editing, so nothing was overwritten.");
      }
      await save(from);
      onClose();
    } catch (e) {
      onClose(`Couldn't undo your changes: ${messageOf(e)}`);
    }
  };

  const status = closing
    ? "Saving…"
    : failedNow
      ? `Couldn't save: ${messageOf(error)}`
      : dirty || isPending
        ? "Saving…"
        : savedAt
          ? `Saved ${formatDateTime(savedAt)}`
          : "Only you can see your scrapbook.";

  // The buttons keep the text box's focus when pressed, so pressing them doesn't save what Cancel is about to drop.
  const keepFocus = (event: React.MouseEvent) => event.preventDefault();
  return (
    <>
      {/* Bold, italics, lists and links; older plain text opens as paragraphs. */}
      <div className="scrapbook-text" aria-describedby="scrapbook-status">
        <Suspense fallback={<p className="muted small">Loading your scrapbook…</p>}>
          <RichTextEditor
            name="scrapbook"
            label={<span className="sr-only">Scrapbook</span>}
            initial={from}
            placeholder="Drop ideas here: anything that comes to mind. Only you can see this."
            noPictures
            minHeight="220px"
            onChange={setText}
            onBlur={() => onBlur.current()}
          />
        </Suspense>
      </div>
      <div className="scrapbook-foot">
        <p id="scrapbook-status" className={`small ${failedNow ? "error-text" : "muted"}`} aria-live="polite">
          {status}
        </p>
        <span className="scrapbook-actions">
          <button type="button" className="small" disabled={closing} onMouseDown={keepFocus} onClick={done}>
            Done
          </button>
          <button type="button" className="ghost small" disabled={closing} onMouseDown={keepFocus} onClick={cancel}>
            Cancel
          </button>
        </span>
      </div>
    </>
  );
}
