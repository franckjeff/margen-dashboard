import { useSignedIn } from "../../auth/AuthProvider";
import { type GuideFor, ROLES } from "../../lib/roles";
import { useUiState } from "../../lib/uiState";
import { AccountSection, ContactsSection, DashboardSection, HabitsSection, QuestionsSection, SignInSection, TasksSection } from "./AccountGuide";
import { AdminAccountSection, AdminEmailsSection, AdminMoreSection, AdminOtherGuidesSection } from "./AdminGuide";
import { AdminFlowSection, AdminNewOrdersSection, AdminOrderSection } from "./AdminOrdersGuide";
import { AdminLeadsSection, AdminPeopleSection, AdminUsersSection } from "./AdminPeopleGuide";
import { AdminAvailabilitySection, AdminTasksSection } from "./AdminWorkGuide";
import type { Section } from "./GuideUi";
import { newRolesGuideSections } from "./NewRolesGuide";
import { NewOrderSection, OrderPageSection, OrdersSection, StatusesSection } from "./OrdersGuide";
import type { Audience } from "./guideText";

// The User guide: how the app works for the signed-in account. Each kind of user sees only what their own
// account can do and see; admins read their own guide, or choose any of the others. Which guide each role reads is
// set in src/lib/roles.ts: Designers' covers their tasks, projects and design work; Dealers' adds Events, Marketing's
// the Athletes page and Events, and Athletes' their own athlete page and Events.
const AUDIENCE_LABELS: Record<GuideFor, string> = {
  admin: "Admin users",
  factory: "Factory users",
  club: "Club users",
  marketing: "Marketing users",
  athlete: "Athlete users",
  dealer: "Dealer users",
  designer: "Designer users",
};

const SUBTITLES: Record<GuideFor, string> = {
  admin: "How to run MARGEN's side of the Dashboard: orders, factories, clubs, users and emails.",
  factory: "How to follow your MARGEN orders and keep their status and shipping up to date.",
  club: "How to follow your organization's MARGEN orders, from confirmation to delivery.",
  marketing: "How to keep MARGEN's athletes and their notes up to date.",
  athlete: "How to keep your athlete page and your events up to date.",
  dealer: "How to find and add MARGEN's events.",
  designer: "How to find and work on the design tasks MARGEN gives you.",
};

export function GuidePage() {
  const { role } = useSignedIn();
  const [stored, setChosen] = useUiState<GuideFor>("guideAudience", "admin");
  // A guide chosen before it was renamed falls back to admins'.
  const chosen: GuideFor = stored in AUDIENCE_LABELS ? stored : "admin";
  const audience: GuideFor = role === "admin" ? chosen : ROLES[role].guide;
  const sections =
    audience === "admin" ? adminGuideSections() : audience === "designer" || audience === "marketing" || audience === "athlete" || audience === "dealer" ? newRolesGuideSections(<SignInSection />, audience) : guideSections(audience);

  const jump = (id: string) => document.getElementById(`guide-${id}`)?.scrollIntoView({ behavior: "smooth", block: "start" });

  return (
    <div className="guide">
      <div className="page-head">
        <div className="title-block">
          <h1>User guide</h1>
          <p className="muted">{SUBTITLES[audience]}</p>
        </div>
        {role === "admin" && (
          <label className="inline-select">
            Guide for
            <select value={chosen} onChange={(e) => setChosen(e.target.value as GuideFor)}>
              {(Object.keys(AUDIENCE_LABELS) as GuideFor[]).map((a) => (
                <option key={a} value={a}>
                  {AUDIENCE_LABELS[a]}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>
      {role === "admin" && audience !== "admin" && (
        <p className="notice">
          You're reading the guide as {AUDIENCE_LABELS[audience].toLowerCase()} see it. They see only their own guide, with no
          way to switch.
        </p>
      )}

      <nav className="card section guide-toc" aria-label="Contents">
        <h2>Contents</h2>
        <ol>
          {sections.map((s) => (
            <li key={s.id}>
              <button type="button" className="link-button" onClick={() => jump(s.id)}>
                {s.title}
              </button>
            </li>
          ))}
        </ol>
      </nav>

      {sections.map((s, i) => (
        <section key={s.id} id={`guide-${s.id}`} className="card section guide-section">
          <h2>
            <span className="guide-number">{i + 1}</span>
            {s.title}
          </h2>
          {s.body}
        </section>
      ))}
    </div>
  );
}

// The admin guide: running MARGEN's side of the Dashboard. Factory and club users never see it.
function adminGuideSections(): Section[] {
  return [
    { id: "admin-account", title: "Your Admin account", body: <AdminAccountSection /> },
    { id: "admin-flow", title: "How an order moves", body: <AdminFlowSection /> },
    { id: "admin-new-orders", title: "Creating orders", body: <AdminNewOrdersSection /> },
    { id: "admin-order", title: "Working on an order", body: <AdminOrderSection /> },
    { id: "admin-people", title: "Organizations, factories and contacts", body: <AdminPeopleSection /> },
    { id: "admin-tasks", title: "Tasks", body: <AdminTasksSection /> },
    { id: "admin-availability", title: "Availability", body: <AdminAvailabilitySection /> },
    { id: "admin-leads", title: "Leads and athletes", body: <AdminLeadsSection /> },
    { id: "admin-users", title: "Users and access", body: <AdminUsersSection /> },
    { id: "admin-emails", title: "Emails", body: <AdminEmailsSection /> },
    { id: "admin-more", title: "Items, reporting and status colors", body: <AdminMoreSection /> },
    { id: "admin-other-guides", title: "The factory and club guides", body: <AdminOtherGuidesSection /> },
  ];
}

function guideSections(audience: Audience): Section[] {
  const factory = audience === "factory";
  const yours = factory ? "your factory" : "your organization";
  const sections: (Section | false)[] = [
    { id: "account", title: factory ? "Your Factory account" : "Your Club account", body: <AccountSection factory={factory} /> },
    { id: "sign-in", title: "Signing in and your password", body: <SignInSection /> },
    { id: "dashboard", title: "The Dashboard", body: <DashboardSection factory={factory} yours={yours} /> },
    { id: "orders", title: "Your orders", body: <OrdersSection factory={factory} /> },
    { id: "order-page", title: "An order's page", body: <OrderPageSection factory={factory} /> },
    { id: "statuses", title: "Statuses explained", body: <StatusesSection audience={audience} /> },
    { id: "contacts", title: "Contacts and emails", body: <ContactsSection factory={factory} yours={yours} /> },
    !factory && { id: "new-order", title: "Placing a new order", body: <NewOrderSection /> },
    factory && { id: "tasks", title: "Your tasks", body: <TasksSection /> },
    factory && { id: "habits", title: "Good habits", body: <HabitsSection /> },
    { id: "questions", title: "Questions and problems", body: <QuestionsSection factory={factory} yours={yours} /> },
  ];
  return sections.filter((s): s is Section => Boolean(s));
}
