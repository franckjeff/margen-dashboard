import { useState, type ReactNode } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate } from "react-router";
import { useSignedIn } from "../../auth/AuthProvider";
import { useConfirm } from "../../components/Confirm";
import { Dialog } from "../../components/Dialog";
import { ListPage, SortHeader } from "../../components/ListPage";
import { useNotice } from "../../components/Notice";
import { BackLink, Dash, FormButtons, Missing, Optional, Options, QueryGate, StatusSelect, loadingState, Needed } from "../../components/ui";
import { expectRows, invalidate, useDbAction, useDeleteRecords } from "../../data/mutations";
import { countNotes, useBugErrors, useBugReports, useNotesAbout, type BugReport } from "../../data/queries";
import { RecordHistory } from "../../components/RecordHistory";
import { BUG_KINDS, BUG_STATUSES, BUG_TONES, CLOSED_BUG_STATUSES, ROLE_LABELS, SUGGESTION_STATUSES, type Role } from "../../lib/constants";
import { formatDate, formatDateTime, plural } from "../../lib/format";
import { deleteManyMessage, deleteMessage, formValues, orNull } from "../../lib/forms";
import { messageOf, supabase, unwrap } from "../../lib/supabase";
import { useUiState } from "../../lib/uiState";
import { NotesSection } from "../notes/NotesSection";
import { APP_VERSION } from "../whatsNew/releases";
import { BugPictures, PicturePicker, storeBugPictures } from "./BugPictures";
import { rememberedPage } from "./lastPage";

// Bugs and suggestions: anyone who can sign in reports a problem with the app, or suggests a feature, and follows it here. Admins see every
// report, ask questions with notes, and close it with a note that's emailed to the person who reported it.
// Everyone else sees only their own, answers with notes, and can reopen one that isn't fixed after all.
// The database enforces who sees and changes what, and sends the emails.

const isClosed = (bug: BugReport) => CLOSED_BUG_STATUSES.includes(bug.status);
const isSuggestion = (bug: Pick<BugReport, "kind">) => bug.kind === "feature";
// A suggestion's Fixed reads Done.
const statusLabels = (bug: Pick<BugReport, "kind">) => (isSuggestion(bug) ? SUGGESTION_STATUSES : BUG_STATUSES);

// "Waiting for reply" is "Waiting for you" to the person it's waiting for.
export function BugBadge({ bug }: { bug: BugReport }) {
  const { userId } = useSignedIn();
  const label = bug.status === "waiting" && bug.reported_by === userId ? "Waiting for you" : statusLabels(bug)[bug.status];
  return <span className={`status tone-${BUG_TONES[bug.status]}`}>{label}</span>;
}

const reporter = (bug: BugReport, userId: string) =>
  bug.reported_by === userId ? "You" : `${bug.reporter_name ?? "Someone"}${bug.reporter_role ? ` · ${ROLE_LABELS[bug.reporter_role as Role] ?? bug.reporter_role}` : ""}`;

// The report form, in a window over the list: a bug (#/bugs/new) or a feature suggestion (#/bugs/suggest). The app adds
// where they were, the version, their browser and screen size, which they'd rarely know.
const FORM = {
  bug: {
    title: "Report a bug",
    titleHint: "In a few words, e.g. The Save button does nothing",
    what: "What happened?",
    whatHint: "What you did, step by step, and what went wrong.",
    why: "What did you expect instead?",
    whyHint: "",
    send: "Send the report",
    missing: "Give the bug a title, and say what happened.",
    sent: "Thank you. Your bug report is sent, and MARGEN will let you know here and by email.",
    noun: "bug report",
  },
  feature: {
    title: "Suggest a feature",
    titleHint: "In a few words, e.g. Export the orders to Excel",
    what: "What would you like?",
    whatHint: "What it would do, and where in the app.",
    why: "How would it help?",
    whyHint: "What it would save you, or what you could do with it.",
    send: "Send the suggestion",
    missing: "Give the suggestion a title, and say what you would like.",
    sent: "Thank you. Your suggestion is sent, and MARGEN will let you know here and by email.",
    noun: "suggestion",
  },
};

function ReportBug({ kind }: { kind: "bug" | "feature" }) {
  const words = FORM[kind];
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { notify } = useNotice();
  const close = () => navigate("/bugs");
  const [pictures, setPictures] = useState<File[]>([]);
  const report = useMutation({
    mutationFn: async (row: { title: string; description: string; expected: string | null; page: string | null }) => {
      const saved = unwrap(
        await supabase
          .from("bug_reports")
          .insert({
            ...row,
            kind,
            app_version: APP_VERSION,
            user_agent: navigator.userAgent.slice(0, 1000),
            screen: `${window.innerWidth}×${window.innerHeight}`,
          })
          .select("id")
          .single<{ id: string }>(),
      );
      // Then its screenshots, which need the report to belong to.
      const failed = pictures.length ? await storeBugPictures(saved!.id, pictures) : 0;
      return { id: saved!.id, failed };
    },
    onSuccess: async ({ id, failed }) => {
      await invalidate(queryClient, "bug_reports");
      if (failed)
        notify("error", `Your ${words.noun} is sent, but ${failed === pictures.length ? "its screenshots and files" : `${failed} of its screenshots and files`} couldn't be added. Add them again on the report.`, { keep: true });
      else notify("success", words.sent, { keep: true });
      navigate(`/bugs/${id}`);
    },
    onError: (error) => notify("error", `Couldn't send the ${words.noun}: ${messageOf(error)}`),
  });

  return (
    <Dialog title={words.title} onClose={close}>
      <form
        className="stack"
        onSubmit={(event) => {
          const v = formValues(event);
          if (!v.title || !v.description) return notify("error", words.missing);
          report.mutate({ title: v.title, description: v.description, expected: orNull(v.expected), page: orNull(v.page) });
        }}
      >
        <label>
          <Needed>Title</Needed>
          <input name="title" required autoFocus data-autofocus autoComplete="off" maxLength={200} placeholder={words.titleHint} />
        </label>
        <label>
          <Needed>{words.what}</Needed>
          <textarea name="description" required rows={4} maxLength={10000} placeholder={words.whatHint} />
        </label>
        <label>
          <Optional>{words.why}</Optional>
          <textarea name="expected" rows={2} maxLength={10000} placeholder={words.whyHint} />
        </label>
        <label>
          <Optional>Where in the app</Optional>
          <input name="page" maxLength={500} autoComplete="off" defaultValue={rememberedPage() ?? ""} placeholder="The page you were on" />
        </label>
        <PicturePicker files={pictures} onChange={setPictures} />
        <p className="muted small">
          The version of the app, your browser and your screen size are added for you. MARGEN gets an email, and you'll get one
          when they have a question or it's {kind === "feature" ? "done" : "fixed"}.
        </p>
        <FormButtons label={words.send} cancel="/bugs" busy={report.isPending} />
      </form>
    </Dialog>
  );
}

export function BugsPage({ id }: { id?: string }) {
  const bugs = useBugReports();
  if (id && id !== "new" && id !== "suggest") {
    return (
      <QueryGate queries={[bugs]}>
        {() => {
          const bug = bugs.data!.find((b) => b.id === id);
          return bug ? <BugPage bug={bug} /> : <Missing back="/bugs" backLabel="Bugs & suggestions" what="report" />;
        }}
      </QueryGate>
    );
  }
  return (
    <>
      {id === "new" && <ReportBug kind="bug" />}
      {id === "suggest" && <ReportBug kind="feature" />}
      <BugList />
    </>
  );
}

// Every report and suggestion for admins, with who sent it; everyone else's own. Open ones until another filter is picked.
function BugList() {
  const ask = useConfirm();
  const { role, userId } = useSignedIn();
  const isAdmin = role === "admin";
  const bugs = useBugReports();
  const removeMany = useDeleteRecords("bug_reports", "bug reports");
  const [status, setStatus] = useUiState("bugsStatusFilter", "open");
  const [kind, setKind] = useUiState("bugsKindFilter", "");
  const all = bugs.data ?? [];
  const shown = (b: BugReport) => (kind === "" || b.kind === kind) && (status === "" || (status === "open" ? !isClosed(b) : b.status === status));

  return (
    <ListPage
      title="Bugs & suggestions"
      count={all.filter(shown).length}
      actions={
        // Side by side, the same color, never split over two lines.
        <span className="button-pair">
          <Link to="/bugs/new" className="button primary">
            Report a bug
          </Link>
          <Link to="/bugs/suggest" className="button primary">
            Suggest a feature
          </Link>
        </span>
      }
      placeholder="Search bugs and suggestions"
      empty={
        isAdmin
          ? "No bug reports or suggestions yet."
          : "You haven't sent any yet. If something in the app doesn't work, Report a bug; if you'd like something new, Suggest a feature."
      }
      loading={loadingState([bugs])}
      filters={
        <>
          <select className="filter" aria-label="Filter by type" value={kind} onChange={(e) => setKind(e.target.value)}>
            <option value="">Bugs and suggestions</option>
            <option value="bug">Bugs</option>
            <option value="feature">Suggestions</option>
          </select>
          <select className="filter" aria-label="Filter by status" value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="open">Open</option>
            <Options labels={BUG_STATUSES} />
            <option value="">All statuses</option>
          </select>
        </>
      }
      deletion={
        isAdmin
          ? {
              nouns: "reports",
              busy: removeMany.isPending,
              onDelete: async (ids, done) => {
                const picked = all.filter((b) => ids.includes(b.id));
                const noteCount = await countNotes("bug_report_id", ids);
                const message = deleteManyMessage(
                  picked.map((b) => b.title),
                  "reports",
                  [noteCount > 0 && `${plural(noteCount, "note")} will be deleted too.`],
                );
                if (await ask(message)) removeMany.mutate(picked.map((b) => ({ id: b.id, label: `"${b.title}"` })), { onSettled: done });
              },
            }
          : undefined
      }
      head={
        <>
          <SortHeader column="title">Title</SortHeader>
          <SortHeader column="kind">Type</SortHeader>
          <SortHeader column="status">Status</SortHeader>
          {isAdmin && <SortHeader column="reporter">Reported by</SortHeader>}
          <SortHeader column="reported">Reported</SortHeader>
          <SortHeader column="page" className="hide-sm">
            Where
          </SortHeader>
        </>
      }
      rows={all.map((b) => ({
        key: b.id,
        to: `/bugs/${b.id}`,
        label: b.title,
        filteredOut: !shown(b),
        sort: {
          title: b.title,
          kind: BUG_KINDS[b.kind],
          status: Object.keys(BUG_STATUSES).indexOf(b.status),
          reporter: b.reporter_name,
          reported: b.created_at,
          page: b.page,
        },
        search: `${b.title} ${b.description} ${b.reporter_name ?? ""} ${b.page ?? ""} ${statusLabels(b)[b.status]} ${BUG_KINDS[b.kind]}`.toLowerCase(),
        cells: (
          <>
            <td>
              <Link to={`/bugs/${b.id}`} className="strong">
                {b.title}
              </Link>
            </td>
            <td>{BUG_KINDS[b.kind]}</td>
            <td>
              <BugBadge bug={b} />
            </td>
            {isAdmin && <td>{reporter(b, userId)}</td>}
            <td>{formatDate(b.created_at)}</td>
            <td className="hide-sm">{b.page ?? <Dash />}</td>
          </>
        ),
      }))}
    />
  );
}

// Fixing or closing a report: the admin's note is emailed to the person who reported it.
function CloseBug({ bug, status, onClose }: { bug: BugReport; status: "fixed" | "closed"; onClose: () => void }) {
  const { userId } = useSignedIn();
  const label = `"${bug.title}"`;
  const save = useDbAction({
    tables: ["bug_reports"],
    run: async (v: { resolution: string; fixed_in: string | null }) =>
      expectRows(
        unwrap(await supabase.from("bug_reports").update({ status, ...v }).eq("id", bug.id).select("id")),
        `${label} wasn't changed. You may not have permission.`,
      ),
    success: () => `${label} is now ${statusLabels(bug)[status]}.`,
    failure: () => `Couldn't change ${label}`,
  });
  const done = isSuggestion(bug) ? "done" : "fixed";
  const who = bug.reported_by === userId ? null : (bug.reporter_name ?? "the person who reported it");
  return (
    <Dialog title={status === "fixed" ? `Mark ${done}` : isSuggestion(bug) ? "Close without doing it" : "Close without a fix"} onClose={onClose}>
      <form
        className="stack"
        onSubmit={(event) => {
          const v = formValues(event);
          if (!v.resolution) return;
          save.mutate({ resolution: v.resolution, fixed_in: status === "fixed" ? orNull(v.fixed_in) : null }, { onSuccess: onClose });
        }}
      >
        <label>
          {status === "fixed" ? (isSuggestion(bug) ? "What was done" : "What was fixed") : "Why it's closed"}
          <textarea
            name="resolution"
            required
            autoFocus
            data-autofocus
            rows={4}
            maxLength={10000}
            placeholder={
              status === "fixed"
                ? isSuggestion(bug)
                  ? "What was added or changed, and where to find it."
                  : "What was wrong, and what changed."
                : "E.g. it works as intended, or it's the same as another report."
            }
          />
        </label>
        {status === "fixed" && (
          <label>
            <Optional>{isSuggestion(bug) ? "Added in version" : "Fixed in version"}</Optional>
            <input name="fixed_in" maxLength={50} autoComplete="off" placeholder={`E.g. the next one after ${APP_VERSION}`} />
          </label>
        )}
        <p className="muted small">{who ? `${who} gets an email with this note.` : "You reported it, so nobody is emailed."}</p>
        <div className="form-actions">
          <button type="submit" className="primary" disabled={save.isPending}>
            {status === "fixed" ? `Mark ${done}` : "Close it"}
          </button>
          <button type="button" onClick={onClose}>
            Cancel
          </button>
        </div>
      </form>
    </Dialog>
  );
}

// Reopening: why it isn't fixed after all, saved as a note (which emails the admins).
function ReopenBug({ bug, onClose }: { bug: BugReport; onClose: () => void }) {
  const label = `"${bug.title}"`;
  const reopen = useDbAction({
    tables: ["bug_reports", "notes"],
    run: async (body: string) => {
      expectRows(
        unwrap(await supabase.from("bug_reports").update({ status: "new" }).eq("id", bug.id).select("id")),
        `${label} wasn't reopened. You may not have permission.`,
      );
      unwrap(await supabase.from("notes").insert({ bug_report_id: bug.id, body }));
    },
    success: () => `${label} is open again.`,
    failure: () => `Couldn't reopen ${label}`,
  });
  return (
    <Dialog title="Reopen" onClose={onClose}>
      <form
        className="stack"
        onSubmit={(event) => {
          const v = formValues(event);
          if (v.body) reopen.mutate(v.body, { onSuccess: onClose });
        }}
      >
        <label>
          <Needed>What's still wrong?</Needed>
          <textarea name="body" required autoFocus data-autofocus rows={4} maxLength={10000} />
        </label>
        <p className="muted small">It's saved as a note, and MARGEN gets an email.</p>
        <div className="form-actions">
          <button type="submit" className="primary" disabled={reopen.isPending}>
            Reopen
          </button>
          <button type="button" onClick={onClose}>
            Cancel
          </button>
        </div>
      </form>
    </Dialog>
  );
}

// The app errors the person who reported it ran into around then, which often show what went wrong. Admins only.
function ErrorsAroundThen({ bug }: { bug: BugReport }) {
  const errors = useBugErrors(bug);
  if (!bug.reported_by) return null;
  return (
    <section className="card section">
      <h2>App errors around then</h2>
      <p className="muted small">Errors the app logged for {bug.reporter_name ?? "them"} in the day before the report, and the hour after.</p>
      {loadingState([errors]) ??
        (errors.data!.length ? (
          <ul className="bug-errors">
            {errors.data!.map((e) => (
              <li key={e.id}>
                <span className="muted small">
                  {formatDateTime(e.last_seen_at)}
                  {e.count > 1 && ` · ${e.count} times`}
                  {e.page && ` · ${e.page}`}
                </span>
                <span>{e.message}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="empty">None.</p>
        ))}
    </section>
  );
}

// One report: what happened, its status, the closing note once it's fixed or closed, and the notes.
function BugPage({ bug }: { bug: BugReport }) {
  const ask = useConfirm();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { notify } = useNotice();
  const { role, userId } = useSignedIn();
  const isAdmin = role === "admin";
  const mine = bug.reported_by === userId;
  const notes = useNotesAbout("bug_report_id", bug.id);
  const noteCount = notes.data?.length ?? 0;
  const [closing, setClosing] = useState<"fixed" | "closed" | null>(null);
  const [reopening, setReopening] = useState(false);
  const label = `"${bug.title}"`;
  const closed = isClosed(bug);

  const setStatus = useDbAction({
    tables: ["bug_reports"],
    run: async (status: string) =>
      expectRows(
        unwrap(await supabase.from("bug_reports").update({ status }).eq("id", bug.id).select("id")),
        `${label} wasn't changed. You may not have permission.`,
      ),
    success: (status) => `${label} is now ${statusLabels(bug)[status]}.`,
    failure: () => `Couldn't change ${label}`,
  });
  const remove = useMutation({
    mutationFn: async () =>
      expectRows(unwrap(await supabase.from("bug_reports").delete().eq("id", bug.id).select("id")), `${label} wasn't deleted.`),
    onSuccess: async () => {
      notify("success", `Deleted ${label}.`, { keep: true });
      navigate("/bugs");
      await invalidate(queryClient, "bug_reports");
    },
    onError: (error) => notify("error", `Couldn't delete ${label}: ${messageOf(error)}`),
  });

  const detail = (term: string, value: ReactNode, wide = false) => (
    <div className={wide ? "wide" : undefined}>
      <dt>{term}</dt>
      <dd>{value}</dd>
    </div>
  );

  return (
    <>
      <BackLink to="/bugs">Bugs &amp; suggestions</BackLink>
      <div className="page-head">
        <div className="title-block">
          <h1>
            {bug.title} <BugBadge bug={bug} />
          </h1>
          <p className="muted">
            {isSuggestion(bug) ? "Suggestion" : "Bug"} · {mine ? (isSuggestion(bug) ? "You suggested it" : "You reported it") : `${isSuggestion(bug) ? "Suggested" : "Reported"} by ${bug.reporter_name ?? "someone"}`} on{" "}
            {formatDate(bug.created_at)}
          </p>
        </div>
        {isAdmin && !closed && (
          <>
            <button type="button" className="primary step-button" onClick={() => setClosing("fixed")}>
              {isSuggestion(bug) ? "Mark done" : "Mark fixed"}
            </button>
            <StatusSelect
              name="Bug report status"
              value={bug.status}
              labels={statusLabels(bug)}
              disabled={setStatus.isPending}
              onChange={(v) => (CLOSED_BUG_STATUSES.includes(v) ? setClosing(v as "fixed" | "closed") : setStatus.mutate(v))}
            />
          </>
        )}
        {closed && (isAdmin || mine) && (
          <button type="button" className="primary step-button" onClick={() => setReopening(true)}>
            Reopen
          </button>
        )}
        {isAdmin && (
          <button
            type="button"
            className="danger"
            disabled={remove.isPending}
            onClick={async () =>
              (await ask(deleteMessage(label, [noteCount > 0 && `Its ${plural(noteCount, "note")} will be deleted too.`]))) && remove.mutate()
            }
          >
            Delete
          </button>
        )}
      </div>
      {closing && <CloseBug bug={bug} status={closing} onClose={() => setClosing(null)} />}
      {reopening && <ReopenBug bug={bug} onClose={() => setReopening(false)} />}
      {bug.status === "waiting" && mine && (
        <p className="notice">MARGEN has a question for you: answer with a note below.</p>
      )}
      <div className="detail-grid stacked titles-outside">
        {closed && bug.resolution && (
          <section className="card section bug-resolution">
            <h2>{statusLabels(bug)[bug.status]}</h2>
            <p className="notes">{bug.resolution}</p>
            <p className="muted small">
              {[bug.closed_at && formatDateTime(bug.closed_at), bug.fixed_in && `${isSuggestion(bug) ? "Added" : "Fixed"} in version ${bug.fixed_in}`].filter(Boolean).join(" · ")}
            </p>
          </section>
        )}
        <section className="card section">
          <h2>{isSuggestion(bug) ? "Suggestion details" : "Bug report details"}</h2>
          <dl className="details across">
            {detail(isSuggestion(bug) ? "Suggested by" : "Reported by", reporter(bug, userId))}
            {detail(isSuggestion(bug) ? "Suggested" : "Reported", formatDateTime(bug.created_at))}
            {detail("Where in the app", bug.page ?? <Dash />)}
            {detail("App version", bug.app_version ?? <Dash />)}
            {detail(isSuggestion(bug) ? "What they'd like" : "What happened", <p className="notes">{bug.description}</p>, true)}
            {detail(isSuggestion(bug) ? "How it would help" : "Expected instead", bug.expected ? <p className="notes">{bug.expected}</p> : <Dash />, true)}
            {isAdmin && detail("Screen", bug.screen ?? <Dash />)}
            {isAdmin && detail("Browser", bug.user_agent ? <span className="small">{bug.user_agent}</span> : <Dash />, true)}
          </dl>
        </section>
        <BugPictures bugId={bug.id} canAdd={isAdmin || mine} />
        <section className="card section">
          <NotesSection
            subject={{ bug_report_id: bug.id }}
            adminsOnly
            placeholder={isAdmin ? "Ask a question, or say what you found…" : "Answer a question, or add anything that helps…"}
            hint={
              isAdmin
                ? mine
                  ? undefined
                  : `${bug.reporter_name ?? "The person who reported it"} gets an email, and the report waits for their answer.`
                : "MARGEN gets an email."
            }
          />
        </section>
        <section className="card section">
          <RecordHistory column="bug_report_id" id={bug.id} />
        </section>
        {isAdmin && !isSuggestion(bug) && <ErrorsAroundThen bug={bug} />}
      </div>
    </>
  );
}
