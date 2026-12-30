import { useQueries, type UseQueryResult } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { Link } from "react-router";
import { useSignedIn } from "../../auth/AuthProvider";
import { loadingState } from "../../components/ui";
import { useBugReports, useCurrentOrders, useLeads, useMenuCount, useMyMentions, useOrderRequests, useTasks, type Task } from "../../data/queries";
import { andList, formatDay, fullName, orderOrganizationName, plural } from "../../lib/format";
import { bugPath } from "../bugs/bugs";
import { LabelTags } from "../labels/labels";
import { orderApprovalsQuery } from "../orders/OrderApprovals";
import { DoneTick, DueWithDays, useToggleDone } from "../tasks/TaskTick";
import { taskPath } from "../tasks/tasks";
import { approvalStep, orderNeed, taskNeeds, type DashboardOrder } from "./needs";
import { MentionRow } from "./Notes";
import { DashSection, Group } from "./Section";
import { dailyLine } from "./welcome";

// The day that matters first for an order, so a late one is on top: when it should ship, or when it's needed.
const firstDay = (o: DashboardOrder) => [o.estimated_ship_date, o.needed_by].filter(Boolean).sort()[0] ?? "9999";

// Everything waiting for the signed-in person, whatever kind of account they have: notes they're tagged in, orders,
// requests, leads, posts, designs, tasks, and answers MARGEN asked them for. A kind with nothing waiting isn't shown.
function useNeeds() {
  const { role, userId } = useSignedIn();
  const admin = role === "admin";
  const factory = role === "factory";
  const tags = admin || role === "marketing" || role === "designer";
  const posts = admin || role === "marketing";

  const mentions = useMyMentions(userId, tags);
  const current = useCurrentOrders(admin || factory);
  const requests = useOrderRequests(admin);
  const leads = useLeads(admin);
  const social = useMenuCount("social", role, userId, posts);
  const tasks = useTasks(role !== "club");
  const bugs = useBugReports();
  // The orders at a step where a file has to be approved: whether there's one to approve yet, as on the order's page.
  // Not for a club: the list is there for its Your orders, but approvals are between MARGEN and the factory.
  const orders = admin || factory ? (current.data ?? []) : [];
  const files = orders.filter(approvalStep);
  const approvals = useQueries({ queries: files.map((o) => orderApprovalsQuery(o)) });

  const asked: UseQueryResult[] = [bugs, ...approvals];
  if (tags) asked.push(mentions);
  if (admin || factory) asked.push(current);
  if (admin) asked.push(requests, leads);
  if (posts) asked.push(social);
  if (role !== "club") asked.push(tasks);

  const needs = orders
    .map((order) => ({ order, need: orderNeed(order, admin ? "admin" : "factory", approvals[files.indexOf(order)]?.data) }))
    .sort((a, b) => firstDay(a.order).localeCompare(firstDay(b.order)));
  return {
    waiting: loadingState(asked),
    mentions: mentions.data ?? [],
    orders: needs.flatMap(({ order, need }) => (need && need !== "waiting" ? [{ order, need }] : [])),
    ordersWaiting: needs.filter((n) => n.need === "waiting").length,
    requests: (requests.data ?? []).filter((r) => r.status === "new"),
    leads: (leads.data ?? []).filter((l) => l.status === "new"),
    posts: social.data ?? 0,
    tasks: taskNeeds(tasks.data ?? [], userId),
    // Someone's own report MARGEN asked a question about.
    questions: (bugs.data ?? []).filter((b) => b.status === "waiting" && b.reported_by === userId),
  };
}

// Under the greeting: how much is waiting, or a good word when nothing is.
export function NeedsLine() {
  const n = useNeeds();
  if (n.waiting) return null;
  const counts: [number, string][] = [
    [n.mentions.length, "mention"],
    [n.orders.length, "order"],
    [n.requests.length, "order request"],
    [n.leads.length, "new lead"],
    [n.posts, "social post"],
    [n.tasks.review.length + n.tasks.changes.length, "design"],
    [n.tasks.late.length, "late task"],
    [n.questions.length, "question from MARGEN"],
  ];
  const parts = counts.filter(([k]) => k).map(([k, noun]) => (noun.startsWith("question") ? plural(k, noun, "questions from MARGEN") : plural(k, noun)));
  if (!parts.length) return <>{dailyLine()}</>;
  return (
    <>
      Waiting for you: <strong>{andList(parts)}</strong>.
    </>
  );
}

function Row({ children, action, before }: { children: ReactNode; action?: ReactNode; before?: ReactNode }) {
  return (
    <li className={before ? "dash-row with-tick" : "dash-row"}>
      {before}
      <div>{children}</div>
      {action && <span className="dash-row-actions">{action}</span>}
    </li>
  );
}
const Button = ({ to, label, children }: { to: string; label?: string; children: ReactNode }) => (
  <Link to={to} className="button small" aria-label={label}>
    {children}
  </Link>
);

export function NeedsYou() {
  const { role } = useSignedIn();
  const n = useNeeds();
  const toggle = useToggleDone();
  const factory = role === "factory";
  if (n.waiting) return <DashSection title="Needs you">{n.waiting}</DashSection>;

  const orderRow = ({ order: o, need }: { order: DashboardOrder; need: { text: string; action: string } }) => (
    <Row key={o.id} action={<Button to={`/customs/${o.id}`} label={`${need.action}: ${o.margen_order_id}`}>{need.action}</Button>}>
      <Link to={`/customs/${o.id}`}>{o.margen_order_id}</Link>
      <p className="muted small">
        {need.text}
        {o.needed_by && `, needed by ${formatDay(o.needed_by)}`}
        {!factory && orderOrganizationName(o) && `, for ${orderOrganizationName(o)}`}
      </p>
    </Row>
  );
  const taskRow = (t: Task) => (
    <Row key={t.id} before={<DoneTick task={t} toggle={toggle} />} action={t.due_date ? <DueWithDays task={t} /> : undefined}>
      <Link to={taskPath(t)}>{t.title}</Link> <LabelTags links={t.labels} />
      {t.project && <p className="muted small">{t.project.name}</p>}
    </Row>
  );
  const designRow = (text: string, action: string) => (t: Task) => (
    <Row key={t.id} action={<Button to={taskPath(t)} label={`${action}: ${t.title}`}>{action}</Button>}>
      <Link to={taskPath(t)}>{t.title}</Link>
      <p className="muted small">{text === "from" ? `Sent by ${t.design?.designer_name ?? "its designer"}` : text}</p>
    </Row>
  );
  // Admins' further tasks are a click away on Tasks: theirs is the longest list already.
  const next = role === "admin" ? n.tasks.soon : [...n.tasks.soon, ...n.tasks.others];
  const waitingOrders = n.ordersWaiting > 0 && (
    <Link to="/production-orders">
      {n.orders.length > 0 ? plural(n.ordersWaiting, "more order") : plural(n.ordersWaiting, "order")}{" "}
      {n.ordersWaiting === 1 ? "waits" : "wait"} for {factory ? "MARGEN's approval" : n.ordersWaiting === 1 ? "its factory" : "their factory"}
    </Link>
  );
  const anything =
    n.mentions.length + n.orders.length + n.ordersWaiting + n.requests.length + n.leads.length + n.posts + n.questions.length + n.tasks.review.length + n.tasks.changes.length + n.tasks.late.length + next.length > 0;

  return (
    <DashSection title="Needs you" className="needs-you">
      {n.mentions.length > 0 && <Group title="Mentions" items={n.mentions} first={3} noun="mention" row={({ note }) => <MentionRow key={note.id} note={note} />} />}
      {n.questions.length > 0 && (
        <Group
          title="Questions from MARGEN"
          items={n.questions}
          first={3}
          noun="question"
          row={(b) => (
            <Row key={b.id} action={<Button to={bugPath(b)}>Answer</Button>}>
              <Link to={bugPath(b)}>{b.title}</Link>
              <p className="muted small">About what you reported</p>
            </Row>
          )}
        />
      )}
      {(n.orders.length > 0 || n.ordersWaiting > 0) && <Group title="Orders" items={n.orders} first={3} noun="order" row={orderRow} foot={waitingOrders} />}
      {n.requests.length > 0 && (
        <Group
          title="Order requests"
          items={n.requests}
          first={3}
          noun="request"
          row={(r) => (
            <Row key={r.id} action={<Button to={`/order-requests/${r.id}`}>Open</Button>}>
              <Link to={`/order-requests/${r.id}`}>{r.organization_name}</Link>
              <p className="muted small">Sent by {r.contact_name}</p>
            </Row>
          )}
        />
      )}
      {n.leads.length > 0 && (
        <Group
          title="New leads"
          items={n.leads}
          first={3}
          noun="lead"
          row={(l) => (
            <Row key={l.id} action={<Button to={`/leads/${l.id}`} label={`Open: ${fullName(l)}`}>Open</Button>}>
              <Link to={`/leads/${l.id}`}>{fullName(l)}</Link>
              <p className="muted small">To contact</p>
            </Row>
          )}
        />
      )}
      {n.posts > 0 && (
        <Group
          title="Social calendar"
          items={[n.posts]}
          first={1}
          noun="post"
          row={() => (
            <Row key="posts" action={<Button to="/social">See posts</Button>}>
              <Link to="/social">
                {plural(n.posts, "post")} {role === "admin" ? "to approve" : "to change"}
              </Link>
            </Row>
          )}
        />
      )}
      {n.tasks.review.length > 0 && <Group title="Designs to review" items={n.tasks.review} first={3} noun="design" row={designRow("from", "Review")} />}
      {n.tasks.changes.length > 0 && <Group title="Changes asked for" items={n.tasks.changes} first={3} noun="design" row={designRow("Sent back to you after a review", "Open")} />}
      {n.tasks.late.length > 0 && <Group title="Your late tasks" items={n.tasks.late} first={3} noun="task" row={taskRow} />}
      {next.length > 0 && <Group title="Your next tasks" items={next} first={role === "admin" ? 3 : 5} noun="task" row={taskRow} />}
      {!anything && <p className="empty">Nothing is waiting for you right now.</p>}
    </DashSection>
  );
}
