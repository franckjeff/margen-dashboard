import { useMutation, useQueryClient } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { Link } from "react-router";
import { useSignedIn } from "../../auth/AuthProvider";
import { useNotice } from "../../components/Notice";
import { Count, loadingState } from "../../components/ui";
import { keys, useDashboardNotes, useFactories, useOrganizations, type Note } from "../../data/queries";
import { ROLE_LABELS } from "../../lib/constants";
import { fullName } from "../../lib/format";
import { DbError, messageOf, supabase } from "../../lib/supabase";
import { NoteMeta } from "../notes/NotesSection";
import { AppErrors } from "./AppErrors";
import { FactoryOrderFlow, OrderFlow } from "./OrderFlow";
import { ArrangedDashboard, type DashboardSection } from "./Arranged";
import { ADMIN_TILES, ADMIN_USUAL, CLUB_TILES, CLUB_USUAL, CountTiles, FACTORY_TILES, FACTORY_USUAL, tileLabels, type CountTile } from "./Counts";
import { Scrapbook } from "./Scrapbook";
import { UpcomingMeetings, UpcomingProjects, UpcomingTasks } from "./Upcoming";
import { dailyLine, greeting, quoteOfTheDay } from "./welcome";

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

// Buttons for what the user starts most often, under Welcome back and the quote. Admins add an order or upload one
// (the same as Add and Import from Excel on New); clubs submit an order, which is no longer in the menu.
function ActionBar() {
  const { role } = useSignedIn();
  return (
    <section className="card action-bar">
      {role === "admin" ? (
        <>
          <Link to="/customs/new" className="button primary">
            Create an order
          </Link>
          <Link to="/customs/import" className="button primary">
            Upload an order
          </Link>
        </>
      ) : (
        <Link to="/order" className="button primary">
          Submit an order
        </Link>
      )}
    </section>
  );
}

// Each role's Dashboard sections, in their usual order. Each user can rearrange theirs (see Arranged.tsx).
// Welcome back and the quote sit side by side unless moved. Each user also picks the blocks of their Counts.
const welcome: DashboardSection = { id: "welcome", label: "Welcome back", half: true, render: () => <Welcome /> };
const quote: DashboardSection = { id: "quote", label: "Quote of the day", half: true, render: () => <QuoteOfTheDay /> };
const actions: DashboardSection = { id: "actions", label: "Actions", render: () => <ActionBar /> };
const tasks: DashboardSection = { id: "tasks", label: "Upcoming tasks", render: () => <UpcomingTasks /> };
const projects: DashboardSection = { id: "projects", label: "My projects", render: () => <UpcomingProjects /> };
const scrapbook: DashboardSection = { id: "scrapbook", label: "Scrapbook", render: () => <Scrapbook /> };
const counts = (label: string, usual: string[], choices: CountTile[], Stats: (props: { tiles: string[] }) => ReactNode): DashboardSection => ({
  id: "counts",
  label,
  tiles: usual,
  tileChoices: choices.map((c) => c.id),
  tileLabels: tileLabels(choices),
  render: (tiles) => <Stats tiles={tiles} />,
});
const SECTIONS: Partial<Record<string, DashboardSection[]>> = {
  admin: [
    welcome,
    quote,
    actions,
    tasks,
    projects,
    { id: "meetings", label: "Upcoming meetings", render: () => <UpcomingMeetings /> },
    { id: "flow", label: "Orders by status", render: () => <OrderFlow /> },
    counts("Counts", ADMIN_USUAL, ADMIN_TILES, ({ tiles }) => <CountTiles tiles={tiles} choices={ADMIN_TILES} />),
    scrapbook,
    { id: "notes", label: "Notes", render: () => <DashboardNotes /> },
    { id: "errors", label: "App errors", render: () => <AppErrors /> },
  ],
  factory: [
    welcome,
    quote,
    tasks,
    { id: "flow", label: "Orders by status", render: () => <FactoryOrderFlow /> },
    counts("Orders", FACTORY_USUAL, FACTORY_TILES, FactoryStats),
    scrapbook,
  ],
  club: [welcome, quote, actions, counts("Orders", CLUB_USUAL, CLUB_TILES, ClubStats), scrapbook],
  marketing: [welcome, quote, tasks, projects, scrapbook],
  designer: [welcome, quote, tasks, scrapbook],
};

export function DashboardPage() {
  const { role } = useSignedIn();
  const sections = SECTIONS[role] ?? [
    welcome,
    quote,
    { id: "account", label: "Your account", render: () => <p className="muted">You're signed in with a {ROLE_LABELS[role]} account. More will appear here soon.</p> },
    scrapbook,
  ];
  return <ArrangedDashboard sections={sections} />;
}

// A factory user's own factory and the counts they chose; the database returns nothing else to them.
function FactoryStats({ tiles }: { tiles: string[] }) {
  const factories = useFactories();
  const waiting = loadingState([factories]);
  if (waiting) return waiting;
  const factory = factories.data![0];
  if (!factory) {
    return <p className="muted">Your account isn't linked to a factory yet. Ask a MARGEN admin to link it on the Users page.</p>;
  }
  return (
    <>
      <p className="muted">Orders assigned to {factory.name}.</p>
      <CountTiles tiles={tiles} choices={FACTORY_TILES} />
    </>
  );
}

// A club user's own organization and the counts they chose; the database returns nothing else to them.
function ClubStats({ tiles }: { tiles: string[] }) {
  const organizations = useOrganizations();
  const waiting = loadingState([organizations]);
  if (waiting) return waiting;
  const organization = organizations.data![0];
  if (!organization) {
    return <p className="muted">Your account isn't linked to an organization yet. Ask a MARGEN admin to link it on the Users page.</p>;
  }
  return (
    <>
      <p className="muted">Orders for {organization.name}.</p>
      <CountTiles tiles={tiles} choices={CLUB_TILES} />
    </>
  );
}

// Notes this user hasn't hidden yet, newest first, each with the contact, organization, athlete, factory, order, lead or task
// it's about. The newest 50 are shown; hiding one brings in the next.
function DashboardNotes() {
  const notes = useDashboardNotes();
  const queryClient = useQueryClient();
  const { notify } = useNotice();

  // Hides a note from this user's Dashboard at once; the note stays on the page it was added to.
  const dismiss = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("note_dismissals").insert({ note_id: id });
      // Already hidden (e.g. from another tab) is fine.
      if (error && error.code !== "23505") throw new DbError(error);
    },
    // Gone from the list at once; then the list is loaded again, which brings in the next note.
    onMutate: (id) =>
      queryClient.setQueryData<{ notes: Note[]; total: number }>(keys.dashboardNotes, (shown) =>
        shown && { notes: shown.notes.filter((n) => n.id !== id), total: shown.total - 1 },
      ),
    onError: (error) => notify("error", `Couldn't hide the note: ${messageOf(error)}`),
    onSettled: () => queryClient.invalidateQueries({ queryKey: keys.dashboardNotes }),
  });

  const waiting = loadingState([notes]);
  if (waiting) return <section className="card section dashboard-notes">{waiting}</section>;

  const { notes: visible, total } = notes.data!;
  // Each note comes with the name of what it's about (see useDashboardNotes).
  const subjectOf = (n: (typeof visible)[number]) => {
    if (n.contact_id) return { kind: "Contact", to: `/contacts/${n.contact_id}`, name: n.contact && fullName(n.contact) };
    if (n.organization_id) return { kind: "Organization", to: `/organizations/${n.organization_id}`, name: n.organization?.name };
    if (n.factory_id) return { kind: "Factory", to: `/factories/${n.factory_id}`, name: n.factory?.name };
    if (n.order_id) return { kind: "Order", to: `/customs/${n.order_id}`, name: n.order?.margen_order_id };
    if (n.lead_id) return { kind: "Lead", to: `/leads/${n.lead_id}`, name: n.lead && fullName(n.lead) };
    if (n.task_id) return { kind: "Task", to: `/tasks/${n.task_id}`, name: n.task?.title };
    if (n.bug_report_id) return { kind: "Bug report", to: `/bugs/${n.bug_report_id}`, name: n.bug?.title };
    return { kind: "Athlete", to: `/athletes/${n.athlete_id}`, name: n.athlete && fullName(n.athlete) };
  };

  return (
    <section className="card section dashboard-notes">
      <h2>
        Notes <Count n={total} />
      </h2>
      {visible.length ? (
        <ol className="notes-list">
          {visible.map((n) => {
            const { kind, to, name } = subjectOf(n);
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
                    <button
                      type="button"
                      className="icon-btn"
                      aria-label="Hide this note from the Dashboard"
                      title="Hide from the Dashboard"
                      onClick={() => dismiss.mutate(n.id)}
                    >
                      ×
                    </button>
                  }
                />
                <p className="note-body">{n.body}</p>
              </li>
            );
          })}
        </ol>
      ) : (
        total === 0 && (
          <p className="empty">No new notes. Notes added to contacts, organizations, athletes and factories appear here until you hide them.</p>
        )
      )}
      {total > visible.length && (
        <p className="muted small">
          The newest {visible.length} of {total}. Hide some to see older ones.
        </p>
      )}
    </section>
  );
}
