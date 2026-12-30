import type { ReactNode } from "react";
import { Link } from "react-router";
import { useSignedIn } from "../../auth/AuthProvider";
import { ROLE_LABELS } from "../../lib/constants";
import { AppErrorsBadge } from "./AppErrors";
import { ArrangedDashboard, type DashboardSection } from "./Arranged";
import { ComingUp } from "./ComingUp";
import { NeedsLine, NeedsYou } from "./NeedsYou";
import { DashboardNotes } from "./Notes";
import { DashboardProjects } from "./Projects";
import { Scrapbook } from "./Scrapbook";
import { ClubOrders, FactoryOrders } from "./YourOrders";
import { greeting, quoteOfTheDay } from "./welcome";

// The Dashboard: a greeting with what's waiting, then the sections. The quote of the day sits quietly at the bottom.

// Each role's sections, in their usual order: wide ones, and those in the right column (half). Each user can rearrange
// theirs (see Arranged.tsx).
const needs: DashboardSection = { id: "needs", label: "Needs you", render: () => <NeedsYou /> };
const coming: DashboardSection = { id: "coming", label: "Coming up", half: true, render: () => <ComingUp /> };
const projects: DashboardSection = { id: "projects", label: "Your projects", half: true, render: () => <DashboardProjects /> };
const notes: DashboardSection = { id: "notes", label: "Notes", half: true, render: () => <DashboardNotes /> };
// Only admins, Marketing and Dealers keep a Scrapbook on their Dashboard.
const scrapbook: DashboardSection = { id: "scrapbook", label: "Scrapbook", render: () => <Scrapbook /> };
const SECTIONS: Partial<Record<string, DashboardSection[]>> = {
  admin: [needs, coming, projects, notes, scrapbook],
  marketing: [needs, coming, projects, notes, scrapbook],
  factory: [needs, { id: "orders", label: "Your orders", half: true, render: () => <FactoryOrders /> }, notes],
  club: [{ id: "orders", label: "Your orders", render: () => <ClubOrders /> }, needs],
  designer: [needs, coming, notes],
  athlete: [needs, coming],
  dealer: [needs, coming, scrapbook],
};

export function DashboardPage() {
  const { role, firstName } = useSignedIn();
  const sections = SECTIONS[role] ?? [
    { id: "account", label: "Your account", render: () => <p className="muted">You&apos;re signed in with a {ROLE_LABELS[role]} account. More will appear here soon.</p> },
  ];
  const [quote, author] = quoteOfTheDay();
  const head = (customize: ReactNode) => (
    <div className="page-head">
      <div className="title-block">
        <h1>{greeting(firstName)}</h1>
        <p className="muted">
          <NeedsLine />
        </p>
        {!firstName && role === "admin" && (
          <p className="muted small">
            Add your first name on the <Link to="/users">Users</Link> page and we&apos;ll greet you by name.
          </p>
        )}
      </div>
      <div className="page-actions">
        {customize}
        {/* What people start most often. Designers add their tasks on Tasks. */}
        {(role === "admin" || role === "marketing" || role === "dealer") && (
          <Link to="/tasks/new" className="button">
            Create a task
          </Link>
        )}
        {(role === "admin" || role === "club") && (
          <Link to="/order" className="button primary step-button">
            {role === "admin" ? "Create an order" : "Submit an order"}
          </Link>
        )}
      </div>
    </div>
  );
  return (
    <div className="record-page dashboard">
      <ArrangedDashboard sections={sections} head={head} />
      <footer className="dash-end">
        <p>
          “{quote}” <cite>{author}</cite>
        </p>
        {role === "admin" && <AppErrorsBadge />}
      </footer>
    </div>
  );
}
