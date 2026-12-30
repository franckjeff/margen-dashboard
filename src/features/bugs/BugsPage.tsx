import { useState, type ReactNode } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Link, Navigate, useNavigate } from "react-router";
import { useSignedIn } from "../../auth/AuthProvider";
import { useConfirm } from "../../components/Confirm";
import { CopyLink } from "../../components/CopyLink";
import { Dialog } from "../../components/Dialog";
import { ListPage, SortHeader } from "../../components/ListPage";
import { useNotice } from "../../components/Notice";
import { BackLink, Dash, Missing, Optional, Options, QueryGate, StatusSelect, loadingState, Needed } from "../../components/ui";
import { expectRows, invalidate, useDbAction, useDeleteRecords } from "../../data/mutations";
import { countNotes, useBugErrors, useBugReports, useNotesAbout, type BugReport } from "../../data/queries";
import { SentenceHistory } from "../../components/SentenceHistory";
import { StepLine } from "../../components/StepLine";
import { BUG_KINDS, BUG_STATUSES, BUG_TONES, CLOSED_BUG_STATUSES, ROLE_LABELS, SUGGESTION_STATUSES, type Role } from "../../lib/constants";
import { formatDate, formatDateTime, plural } from "../../lib/format";
import { deleteManyMessage, deleteMessage, formValues, orNull } from "../../lib/forms";
import { messageOf, supabase, unwrap } from "../../lib/supabase";
import { useUiState } from "../../lib/uiState";
import { NotesSection } from "../notes/NotesSection";
import { APP_VERSION } from "../whatsNew/releases";
import { BugPictures } from "./BugPictures";
import { bugPath } from "./bugs";
import { bugSentence, bugSteps } from "./bugSteps";
import { ReportBug } from "./ReportBug";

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

export function BugsPage({ id }: { id?: string }) {
  const navigate = useNavigate();
  const bugs = useBugReports();
  if (id && id !== "new" && id !== "suggest") {
    return (
      <QueryGate queries={[bugs]}>
        {() => {
          // #/bugs/21 by its number; an old #/bugs/<id> link moves to that.
          const byNumber = /^\d+$/.test(id);
          const bug = bugs.data!.find((b) => (byNumber ? String(b.number) === id : b.id === id));
          if (!bug) return <Missing back="/bugs" backLabel="Bugs & suggestions" what="report" />;
          return byNumber ? <BugPage bug={bug} /> : <Navigate to={bugPath(bug)} replace />;
        }}
      </QueryGate>
    );
  }
  return (
    <>
      {(id === "new" || id === "suggest") && (
        <ReportBug
          kind={id === "new" ? "bug" : "feature"}
          onClose={() => navigate("/bugs")}
          onSent={(sent) => navigate(bugPath(sent))}
        />
      )}
      <BugList />
    </>
  );
}

// What's open, under the list's title: "7 open, 2 waiting for a reply."
function openSummary(all: BugReport[], isAdmin: boolean) {
  const open = all.filter((b) => !isClosed(b));
  const waiting = open.filter((b) => b.status === "waiting").length;
  if (!open.length) return all.length ? "Nothing open." : undefined;
  return `${open.length} open${waiting ? `, ${waiting} waiting for ${isAdmin ? "a reply" : "you"}` : ""}.`;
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
      intro={bugs.data && openSummary(all, isAdmin)}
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
        to: bugPath(b),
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
        search: `#${b.number} ${b.title} ${b.description} ${b.reporter_name ?? ""} ${b.page ?? ""} ${statusLabels(b)[b.status]} ${BUG_KINDS[b.kind]}`.toLowerCase(),
        cells: (
          <>
            <td>
              <Link to={bugPath(b)} className="strong">
                <span className="muted">#{b.number}</span> {b.title}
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

// What its History lists under each sentence.
const HISTORY_FIELDS = { title: "Title", resolution: "Note", fixed_in: "Version", description: "What happened", expected: "Expected instead" };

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

  const suggestion = isSuggestion(bug);
  const detail = (term: string, value: ReactNode) => (
    <div>
      <dt>{term}</dt>
      <dd>{value}</dd>
    </div>
  );

  return (
    <div className="record-page">
      <BackLink to="/bugs">Bugs &amp; suggestions</BackLink>
      <div className="page-head">
        <div className="title-block">
          <h1>
            <span className="muted">#{bug.number}</span> {bug.title}
          </h1>
          <p className="muted">
            {isSuggestion(bug) ? "Suggestion" : "Bug"}. {mine ? (isSuggestion(bug) ? "You suggested it" : "You reported it") : `${isSuggestion(bug) ? "Suggested" : "Reported"} by ${bug.reporter_name ?? "someone"}`} on{" "}
            {formatDate(bug.created_at)}.
          </p>
        </div>
        <div className="page-actions">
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
          <CopyLink path={bugPath(bug)} what={`${isSuggestion(bug) ? "suggestion" : "bug"} #${bug.number}`} />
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
      </div>
      {closing && <CloseBug bug={bug} status={closing} onClose={() => setClosing(null)} />}
      {reopening && <ReopenBug bug={bug} onClose={() => setReopening(false)} />}
      {bug.status === "waiting" && mine && (
        <p className="notice">MARGEN has a question for you: answer with a note below.</p>
      )}
      <section className="card" aria-label="Progress and details">
        <StepLine steps={bugSteps(bug, { mine, admin: isAdmin })} />
        <div className="record-facts">
          <div>
            <h3>{suggestion ? "What they'd like" : "What happened"}</h3>
            <p className="pre-line">{bug.description}</p>
          </div>
          <div>
            <h3>{suggestion ? "How it would help" : "Expected instead"}</h3>
            {bug.expected ? <p className="pre-line">{bug.expected}</p> : <p className="muted">Not given</p>}
          </div>
          <div>
            <h3>Details</h3>
            <dl className="facts">
              {detail(suggestion ? "Suggested by" : "Reported by", reporter(bug, userId))}
              {detail(suggestion ? "Suggested" : "Reported", formatDateTime(bug.created_at))}
              {detail("Where", bug.page ?? <Dash />)}
              {detail("App version", bug.app_version ?? <Dash />)}
              {isAdmin && bug.screen && detail("Screen", bug.screen)}
            </dl>
            {isAdmin && bug.user_agent && (
              <details className="bug-browser">
                <summary>Browser</summary>
                <p className="muted small">{bug.user_agent}</p>
              </details>
            )}
          </div>
        </div>
      </section>
      {closed && bug.resolution && (
        <section className="card section bug-resolution">
          <h2>{bug.status === "closed" ? "Why it's closed" : suggestion ? "What was done" : "What was fixed"}</h2>
          <p className="pre-line">{bug.resolution}</p>
        </section>
      )}
      <BugPictures bugId={bug.id} canAdd={isAdmin || mine} />
      <div className="record-row">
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
          <SentenceHistory column="bug_report_id" id={bug.id} fields={HISTORY_FIELDS} sentence={bugSentence(suggestion)} />
        </section>
      </div>
      {isAdmin && !suggestion && <ErrorsAroundThen bug={bug} />}
    </div>
  );
}
