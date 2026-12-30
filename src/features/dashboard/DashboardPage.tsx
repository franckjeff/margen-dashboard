import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { MenuIcon } from "../../components/icons";
import { Link } from "react-router";
import { useSignedIn } from "../../auth/AuthProvider";
import { useNotice } from "../../components/Notice";
import { Count, loadingState } from "../../components/ui";
import { keys, useDashboardNotes, useMyMentions, type Mention, type Note } from "../../data/queries";
import { ROLE_LABELS } from "../../lib/constants";
import { fullName } from "../../lib/format";
import { DbError, messageOf, supabase } from "../../lib/supabase";
import { NoteMeta } from "../notes/NotesSection";
import { NoteBody } from "../notes/mentions";
import { AppErrorsBadge } from "./AppErrors";
import { FactoryOrderFlow, OrderFlow } from "./OrderFlow";
import { ArrangedDashboard, type DashboardSection } from "./Arranged";
import { Counts, counterTiles } from "./Counts";
import { Scrapbook } from "./Scrapbook";
import { UpcomingMeetings, UpcomingProjects, UpcomingTasks } from "./Upcoming";
import { dailyLine, greeting, quoteOfTheDay } from "./welcome";
import { bugPath } from "../bugs/bugs";
import { taskPath } from "../tasks/tasks";

function Welcome() {
  const { role, firstName } = useSignedIn();
  return (
    <section className="card welcome">
      <p className="eyebrow">Welcome back</p>
      <h1>{greeting(firstName)}</h1>
      <p className="welcome-line">{dailyLine()}</p>
      {!firstName && role === "admin" && (
        <p className="muted small">
          Add your first name on the <Link to="/users">Users</Link> page and we'll greet you by name.
        </p>
      )}
    </section>
  );
}

function QuoteOfTheDay() {
  const [quote, author] = quoteOfTheDay();
  return (
    <figure className="card quote">
      <p className="eyebrow">Quote of the day</p>
      <blockquote>“{quote}”</blockquote>
      <figcaption>{author}</figcaption>
    </figure>
  );
}

// Buttons for what the user starts most often, under Welcome back and the quote. Admins create an order (the same as
// Add on New); clubs submit an order, which is no longer in the menu. Admins, Marketing and Dealer users create a
// task (Designers add theirs on My tasks).
function ActionBar() {
  const { role } = useSignedIn();
  return (
    <section className="card action-bar">
      {role === "admin" && (
        <Link to="/order" className="button primary action-button">
          <MenuIcon name="Orders" />
          Create an order
        </Link>
      )}
      {role === "club" && (
        <Link to="/order" className="button primary action-button">
          <MenuIcon name="Orders" />
          Submit an order
        </Link>
      )}
      {(role === "admin" || role === "marketing" || role === "dealer") && (
        <Link to="/tasks/new" className="button primary action-button">
          <MenuIcon name="tasks" />
          Create a task
        </Link>
      )}
    </section>
  );
}

// Each role's Dashboard sections, in their usual order. Each user can rearrange theirs (see Arranged.tsx).
// Welcome back and the quote sit side by side unless moved.
const welcome: DashboardSection = { id: "welcome", label: "Welcome back", half: true, render: () => <Welcome /> };
const quote: DashboardSection = { id: "quote", label: "Quote of the day", half: true, render: () => <QuoteOfTheDay /> };
const actions: DashboardSection = { id: "actions", label: "Actions", render: () => <ActionBar /> };
const tasks: DashboardSection = { id: "tasks", label: "Upcoming tasks", render: () => <UpcomingTasks /> };
const projects: DashboardSection = { id: "projects", label: "My projects", render: () => <UpcomingProjects /> };
// Admins and Marketing see their projects and upcoming tasks side by side.
const projectsHalf: DashboardSection = { ...projects, half: true };
const tasksHalf: DashboardSection = { ...tasks, half: true };
// Only admins, Marketing and Dealers keep a Scrapbook on their Dashboard.
const scrapbook: DashboardSection = { id: "scrapbook", label: "Scrapbook", render: () => <Scrapbook /> };
const mentions: DashboardSection = { id: "mentions", label: "Mentions", render: () => <Mentions /> };
const notes: DashboardSection = { id: "notes", label: "Notes", render: () => <DashboardNotes /> };
// Counts: My tasks for everyone with tasks, and open bug reports for admins (see Counts.tsx).
// Each counter in it is a tile of its own: Customize moves, removes and adds them back one by one.
const counts: DashboardSection = { id: "counts", label: "Counts", render: (b) => <Counts tiles={b?.tiles} />, tiles: counterTiles };
const SECTIONS: Partial<Record<string, DashboardSection[]>> = {
  admin: [
    welcome,
    quote,
    actions,
    counts,
    mentions,
    projectsHalf,
    tasksHalf,
    { id: "meetings", label: "Upcoming meetings", render: () => <UpcomingMeetings /> },
    { id: "flow", label: "Orders by status", render: () => <OrderFlow /> },
    scrapbook,
    notes,
    { id: "errors", label: "App errors", render: () => <AppErrorsBadge /> },
  ],
  factory: [welcome, quote, counts, tasks, { id: "flow", label: "Orders by status", render: () => <FactoryOrderFlow /> }, notes],
  club: [welcome, quote, actions],
  marketing: [welcome, quote, actions, counts, mentions, projectsHalf, tasksHalf, { id: "meetings", label: "Upcoming meetings", render: () => <UpcomingMeetings /> }, notes, scrapbook],
  designer: [welcome, quote, counts, mentions, tasks, { id: "meetings", label: "Upcoming meetings", render: () => <UpcomingMeetings /> }, notes],
  athlete: [welcome, quote, counts, tasks],
  dealer: [welcome, quote, actions, counts, tasks, { id: "meetings", label: "Upcoming meetings", render: () => <UpcomingMeetings /> }, scrapbook],
};

export function DashboardPage() {
  const { role } = useSignedIn();
  const sections = SECTIONS[role] ?? [
    welcome,
    quote,
    { id: "account", label: "Your account", render: () => <p className="muted">You're signed in with a {ROLE_LABELS[role]} account. More will appear here soon.</p> },
  ];
  return <ArrangedDashboard sections={sections} />;
}

// Opens the page a note is on with its Notes box ready, tagging the note's author (see NotesSection).
function ReplyLink({ to, noteId }: { to: string; noteId: string }) {
  return (
    <Link to={`${to}?reply=${noteId}`} className="button small note-reply" title="Answer on the page this note is on">
      Reply
    </Link>
  );
}

// How many notes show before View all.
const NOTES_FIRST = 5;

// Notes this user hasn't hidden yet, newest first, each with the contact, organization, athlete, factory, order, lead or task
// it's about. The newest 50 are shown; hiding one brings in the next. Admins see every note; factory, Marketing and
// Designer users see the notes they can read (their orders; athletes, projects and tasks; their tasks), not their own.
function DashboardNotes() {
  const { userId, role } = useSignedIn();
  const notes = useDashboardNotes(role === "admin" ? undefined : userId);
  const queryClient = useQueryClient();
  const { notify } = useNotice();

  // Notes hidden here: kept out even if a reload that started before the hiding was saved brings one back (that used
  // to show a hidden note again, and hiding it twice failed).
  const [hidden, setHidden] = useState<Set<string>>(() => new Set());
  // The newest 5 show; View all unfolds the rest of what's loaded.
  const [showAll, setShowAll] = useState(false);

  // Hides a note from this user's Dashboard at once; the note stays on the page it was added to.
  const dismiss = useMutation({
    mutationFn: async (id: string) => {
      // Already hidden (e.g. from another tab) is fine: nothing to add.
      const { error } = await supabase.from("note_dismissals").upsert({ note_id: id }, { onConflict: "user_id,note_id", ignoreDuplicates: true });
      if (error && error.code !== "23505") throw new DbError(error);
    },
    // Gone from the list at once; a reload already under way is stopped, then the list is loaded again, which
    // brings in the next note.
    onMutate: async (id) => {
      setHidden((ids) => new Set(ids).add(id));
      await queryClient.cancelQueries({ queryKey: keys.dashboardNotes });
    },
    onError: (error, id) => {
      setHidden((ids) => {
        const next = new Set(ids);
        next.delete(id);
        return next;
      });
      notify("error", `Couldn't hide the note: ${messageOf(error)}`);
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: keys.dashboardNotes }),
  });

  const waiting = loadingState([notes]);
  if (waiting) return <section className="card section dashboard-notes">{waiting}</section>;

  const loaded = notes.data!.notes.filter((n) => !hidden.has(n.id));
  const total = notes.data!.total - (notes.data!.notes.length - loaded.length);
  const visible = showAll ? loaded : loaded.slice(0, NOTES_FIRST);

  return (
    <section className="card section dashboard-notes">
      <h2>
        Notes <Count n={total} />
      </h2>
      {visible.length ? (
        <ol className="notes-list">
          {visible.map((n) => {
            const { kind, to, name } = noteSubject(n, role);
            return (
              <li key={n.id} className="note">
                <NoteMeta
                  note={n}
                  before={
                    <>
                      <span className="status tone-accent">{kind}</span>
                      <Link to={to} className="strong">
                        {name ?? "Unknown"}
                      </Link>
                    </>
                  }
                  after={
                    <>
                    <ReplyLink to={to} noteId={n.id} />
                    <button
                      type="button"
                      className="icon-btn"
                      aria-label="Hide this note from the Dashboard"
                      title="Hide from the Dashboard"
                      onClick={() => dismiss.mutate(n.id)}
                    >
                      ×
                    </button>
                    </>
                  }
                />
                <NoteBody note={n} />
              </li>
            );
          })}
        </ol>
      ) : (
        total === 0 && (
          <p className="empty">
            {role === "admin"
              ? "No new notes. Notes added to contacts, organizations, athletes and factories appear here until you hide them."
              : "No new notes. Notes others add on the pages you can see appear here until you hide them."}
          </p>
        )
      )}
      {!showAll && loaded.length > visible.length && (
        <button type="button" className="ghost small" onClick={() => setShowAll(true)}>
          View all ({total})
        </button>
      )}
      {showAll && total > loaded.length && (
        <p className="muted small">
          The newest {loaded.length} of {total}. Hide some to see older ones.
        </p>
      )}
    </section>
  );
}

// What a note is about, with a link: each note comes with the name of its record (see NOTE_COLUMNS).
// A factory user's own factory opens as My factory.
function noteSubject(n: Note, role?: string) {
  if (n.contact_id) return { kind: "Contact", to: `/contacts/${n.contact_id}`, name: n.contact && fullName(n.contact) };
  if (n.organization_id) return { kind: "Organization", to: `/organizations/${n.organization_id}`, name: n.organization?.name };
  if (n.factory_id) return { kind: "Factory", to: role === "factory" ? "/my-factory" : `/factories/${n.factory_id}`, name: n.factory?.name };
  if (n.order_id) return { kind: "Order", to: `/customs/${n.order_id}`, name: n.order?.margen_order_id };
  if (n.lead_id) return { kind: "Lead", to: `/leads/${n.lead_id}`, name: n.lead && fullName(n.lead) };
  if (n.task_id) return { kind: "Task", to: n.task ? taskPath(n.task) : `/tasks/${n.task_id}`, name: n.task?.title };
  if (n.bug_report_id) return { kind: "Bug report", to: n.bug ? bugPath(n.bug) : `/bugs/${n.bug_report_id}`, name: n.bug?.title };
  if (n.project_id) return { kind: "Project", to: `/projects/${n.project_id}`, name: n.project?.name };
  if (n.social_post_id) return { kind: "Social post", to: `/social/${n.social_post_id}`, name: n.social?.title };
  return { kind: "Athlete", to: `/athletes/${n.athlete_id}`, name: n.athlete && fullName(n.athlete) };
}

// Notes this person is tagged in with @, newest first, until they tick each one off with Done.
function Mentions() {
  const { userId } = useSignedIn();
  const mentions = useMyMentions(userId);
  const queryClient = useQueryClient();
  const { notify } = useNotice();
  const done = useMutation({
    mutationFn: async (noteId: string) => {
      const { error } = await supabase.rpc("mention_done", { note_id: noteId });
      if (error) throw new DbError(error);
    },
    onMutate: (noteId) => queryClient.setQueryData<Mention[]>(keys.myMentions, (shown) => shown?.filter((m) => m.note_id !== noteId)),
    onError: (error) => notify("error", `Couldn't tick off the mention: ${messageOf(error)}`),
    onSettled: () => queryClient.invalidateQueries({ queryKey: keys.myMentions }),
  });

  const waiting = loadingState([mentions]);
  if (waiting) return <section className="card section dashboard-notes">{waiting}</section>;
  const list = mentions.data!;
  return (
    <section className="card section dashboard-notes">
      <h2>
        Mentions <Count n={list.length} />
      </h2>
      {list.length ? (
        <ol className="notes-list">
          {list.map(({ note }) => {
            const { kind, to, name } = noteSubject(note);
            return (
              <li key={note.id} className="note">
                <NoteMeta
                  note={note}
                  before={
                    <>
                      <span className="status tone-accent">{kind}</span>
                      <Link to={to} className="strong">
                        {name ?? "Unknown"}
                      </Link>
                    </>
                  }
                  after={
                    <>
                      <ReplyLink to={to} noteId={note.id} />
                      <button type="button" className="small mention-done" onClick={() => done.mutate(note.id)} title="Take it off your Dashboard">
                        Done
                      </button>
                    </>
                  }
                />
                <NoteBody note={note} />
              </li>
            );
          })}
        </ol>
      ) : (
        <p className="empty">No mentions. When someone tags you with @ in a note, it shows here.</p>
      )}
    </section>
  );
}
