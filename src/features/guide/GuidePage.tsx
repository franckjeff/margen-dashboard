import type { ReactNode } from "react";
import { Link } from "react-router";
import { useSignedIn } from "../../auth/AuthProvider";
import { OrderBadge, ProductionBadge } from "../../components/ui";
import { ORDER_LISTS, ORDER_STATUSES, PAGES, PRODUCTION_STATUSES, orderListOf, type OrderList } from "../../lib/constants";
import { useUiState } from "../../lib/uiState";
import { ROLES, type GuideFor } from "../../lib/roles";
import { ORDER_STATUS_MEANINGS, type Audience } from "./guideText";
import { newRolesGuideSections } from "./NewRolesGuide";
import { StatusFlow } from "./StatusFlow";
import {
  AdminAccountSection,
  AdminEmailsSection,
  AdminFlowSection,
  AdminLeadsSection,
  AdminMoreSection,
  AdminNewOrdersSection,
  AdminOrderSection,
  AdminOtherGuidesSection,
  AdminPeopleSection,
  AdminTasksSection,
  AdminAvailabilitySection,
  AdminUsersSection,
} from "./AdminGuide";
import { Ui, type Section } from "./GuideUi";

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
  factory: "How to follow your MARGEN orders and keep their production and shipping up to date.",
  club: "How to follow your organization's MARGEN orders, from confirmation to delivery.",
  marketing: "How to keep MARGEN's athletes and their notes up to date.",
  athlete: "How to keep your athlete page and your events up to date.",
  dealer: "How to find and add MARGEN's events.",
  designer: "How to find and work on the design tasks MARGEN gives you.",
};

// What each order page holds, in plain words.
const LIST_DESCRIPTIONS: Record<OrderList | "archived-orders", string> = {
  customs: "Orders not assigned to a factory yet.",
  "production-orders": "Orders assigned to a factory and being made.",
  "shipped-orders": "Orders on their way or delivered.",
  "archived-orders": "Orders that won't go ahead, and shipped orders MARGEN has archived.",
};
const pageLabel = (name: string) => PAGES.find((p) => p.name === name)?.label;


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

function AccountSection({ factory }: { factory: boolean }) {
  return (
    <>
      <p>
        {factory
          ? "The MARGEN Dashboard is where MARGEN shares custom orders with its factories. With a Factory account you see the orders assigned to your factory and tell MARGEN, and the club, how each one is progressing."
          : "The MARGEN Dashboard is where you follow your organization's custom orders with MARGEN: their status, how production is going, when they ship and what's in them."}
      </p>
      <div className="guide-columns">
        <div>
          <h3>What you can do</h3>
          <ul>
            <li>See every order {factory ? "assigned to your factory" : "of your organization"}, and its items, sizes and quantities.</li>
            {factory ? (
              <>
                <li>
                  Set each order's <strong>factory order ID</strong>, your own reference for it.
                </li>
                <li>
                  Update each order's <strong>production status</strong>.
                </li>
                <li>
                  See where to ship it: the recipient, their phone, the delivery address and any shipping note.
                </li>
                <li>
                  Update its <strong>shipping details</strong>: estimated and actual shipping dates, shipping method and tracker.
                  Marking it Shipped asks for the actual shipping date (today to start with), the shipping method and the
                  tracker.
                </li>
              </>
            ) : (
              <>
                <li>Follow each order's status and production status.</li>
                <li>See when it's expected to ship, when it shipped, how, and its tracking link.</li>
              </>
            )}
            <li>Select orders to add up their pieces.</li>
            <li>
              Manage {factory ? "your factory's" : "your organization's"} <strong>contacts</strong>, and choose who gets MARGEN's emails.
            </li>
            {!factory && <li>Send MARGEN a new order with the Submit an order button on your Dashboard.</li>}
            <li>Change your own password.</li>
          </ul>
        </div>
        <div>
          <h3>What stays with MARGEN</h3>
          <ul>
            <li>Creating, changing{factory ? ", importing" : ""} and deleting orders, and their items.</li>
            <li>The order status (Received, Ready for prod, In production…).</li>
            <li>Archiving orders.</li>
            {factory ? (
              <>
                <li>Club names and details, which you don't see.</li>
                <li>Orders of other factories, which you don't see.</li>
              </>
            ) : (
              <>
                <li>The production status and shipping details, which the factory updates.</li>
                <li>Orders of other organizations, which you don't see.</li>
              </>
            )}
          </ul>
        </div>
      </div>
      <p className="guide-tip">
        {factory ? (
          <>
            <strong>Your updates are visible.</strong> MARGEN sees your changes straight away, and so does the club that placed
            the order: clubs follow their orders' production status and shipping details in this Dashboard. Keep them accurate
            and current.
          </>
        ) : (
          <>
            <strong>Always up to date.</strong> When MARGEN or the factory updates an order, you see it here straight away, so
            there's no need to ask for a status update.
          </>
        )}
      </p>
      <h3>The menu</h3>
      <p>
        Your menu has <Ui>Dashboard</Ui>, your home page; <Ui>Received &amp; ready</Ui>, <Ui>In production</Ui>, <Ui>Shipped</Ui> and{" "}
        <Ui>Archived</Ui>, under <em>Orders</em>;{factory && <> <Ui>Projects</Ui>, your factory&apos;s own projects and those your tasks are part of, and <Ui>My tasks</Ui>, what MARGEN asked you to do;</>}{" "}
        and <Ui>{factory ? "My factory" : "My organization"}</Ui>, its details and the people at it. Click <em>Orders</em> to open
        or close its group. At the foot of the menu, under <em>Help</em>, are this <Ui>User guide</Ui>,{" "}
        <Ui>What&apos;s new</Ui>, what changed in each version, and <Ui>Bugs &amp; suggestions</Ui>, to tell MARGEN when
        something in the app doesn&apos;t work, or suggest something new. Below them you'll find your email, your access level (
        <em>{factory ? "Factory" : "Club"}</em>), a button that switches between light and dark mode, and the links{" "}
        <Ui>Change password</Ui> and <Ui>Sign out</Ui>.
      </p>
      <p>
        On a computer, double-click the menu's background to fold it into a thin strip and give the page more room. Click the
        strip to open it again. On a phone, your email and those buttons are at the top, and the menu opens from the{" "}
        <Ui>Menu</Ui> button. The Dashboard works in any modern web browser, on a computer, tablet or phone; there's nothing
        to install.
      </p>
    </>
  );
}

function SignInSection() {
  return (
    <>
      <p>A MARGEN admin creates your account, and you receive a welcome email with your sign-in email and a temporary password.</p>
      <h3>The first time: choose your password</h3>
      <ol className="guide-steps">
        <li>
          Click <Ui>Sign in</Ui> in the welcome email, or go to the address MARGEN gave you.
        </li>
        <li>Sign in with your email address and the temporary password from the email.</li>
        <li>
          You're asked to choose your own password, of at least 8 characters. Enter it twice and click <Ui>Save and continue</Ui>.
          The Dashboard then opens.
        </li>
      </ol>
      <p>
        No welcome email? Check your spam folder, or use <Ui>Forgot your password?</Ui> on the sign-in page: you get an email with a
        link to choose a password. <strong>Open the link in the same browser</strong> you used to ask for it, otherwise it won't work.
      </p>
      <h3>Changing your password</h3>
      <ol className="guide-steps">
        <li>
          Click <Link to="/account">Change password</Link> at the bottom of the menu.
        </li>
        <li>Enter your current password, then the new one twice.</li>
        <li>
          Click <Ui>Change password</Ui>. You're taken back to the Dashboard with a confirmation message.
        </li>
      </ol>
      <p>
        Forgot your password? Use <Ui>Forgot your password?</Ui> on the sign-in page at any time. On a shared computer, always
        click <Ui>Sign out</Ui> when you're done.
      </p>
    </>
  );
}

function DashboardSection({ factory, yours }: { factory: boolean; yours: string }) {
  return (
    <>
      <p>
        The Dashboard opens when you sign in. It greets you with a line for the day and a quote
        {factory ? "" : ", and its Submit an order button starts a new order"}.
      </p>
      {factory && (
        <>
          <p>
            Below are your <strong>Counts</strong>, with how many of your tasks are still to do and how many projects are open (click one to open its page),
            and your <strong>Upcoming tasks</strong>: the 10 tasks MARGEN gave you that are due soonest. Tick a task's
            circle to mark it done, or click its title to open it.
          </p>
          <p>
            <strong>Orders by status</strong> shows how many of {yours}&apos;s orders are <em>In production</em>, at each
            production step, and <em>Shipped</em>. Click one to open those orders.
          </p>
          <p>
            <strong>Notes</strong> lists the newest notes MARGEN added to {yours}&apos;s orders, each with a link to its order.
            Click <Ui>Reply</Ui> to answer it on the order&apos;s page, or the <Ui>×</Ui> beside one to hide it from your
            Dashboard; it stays on the order.
          </p>
        </>
      )}
      <p>
        To arrange your Dashboard your way, click <Ui>Customize</Ui> at the top. Drag each section by its bar, or use the arrows;
        <Ui>Remove</Ui> the ones you don&apos;t need, and add them back under <em>Add a section</em>; set any to{" "}
        <Ui>Half width</Ui> so two sit side by side; and move or remove each counter in Counts on its own. Click{" "}
        <Ui>Done</Ui> to keep it. Your layout follows you to any device, and <Ui>Reset to usual</Ui> brings back the usual one.
      </p>
    </>
  );
}

function OrdersSection({ factory }: { factory: boolean }) {
  return (
    <>
      <p>
        {factory ? "The orders assigned to your factory" : "Your organization's orders"} are on four pages under <em>Orders</em>,
        newest first, one for each stage of an order, decided by its order status. Click one in the menu, or any count on the
        Dashboard. Each menu entry shows how many orders its page lists.
      </p>
      <div className="table-wrap">
        <table className="static">
          <thead>
            <tr>
              <th>Page</th>
              <th>Order statuses on it</th>
              <th>What it holds</th>
            </tr>
          </thead>
          <tbody>
            {[...(Object.keys(ORDER_LISTS) as OrderList[]), "archived-orders" as const].map((list) => (
              <tr key={list}>
                <td className="strong">{pageLabel(list)}</td>
                <td>
                  <span className="guide-badges">
                    {(list === "archived-orders" ? ["cancelled"] : ORDER_LISTS[list]).map((s) => (
                      <OrderBadge key={s} status={s} />
                    ))}
                    {list === "archived-orders" && <span className="muted small">or archived</span>}
                  </span>
                </td>
                <td>{LIST_DESCRIPTIONS[list]}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <ul>
        <li>
          <strong>Search</strong> by order ID{factory ? ", factory order ID" : ""} or status. The list narrows as you type, and
          its count follows.
        </li>
        <li>
          <strong>Columns</strong>: Margen order ID, {factory ? "factory order ID, " : ""}order status, production status,
          estimated shipping date and pieces. On a phone each order shows as a card, with these as its lines.
        </li>
        {factory && (
          <>
            <li>
              <strong>Production</strong>: pick the new status from the list in the order's row. It's saved as soon as you pick
              it.
            </li>
            <li>
              <strong>Factory order ID</strong>: type your reference for the order in its row. It's saved when you press Enter
              or click elsewhere; Escape puts back the saved one. Each order needs its own.
            </li>
            <li>
              <strong>Est. shipping</strong>: click the date, or the calendar icon when there's none, and pick the day you
              expect to ship in the calendar. It's saved as soon as you pick it. <Ui>Today</Ui> picks today and{" "}
              <Ui>Clear</Ui> removes the date. A date that has passed shows in red until the order ships.
            </li>
            <li>
              A message at the top of the page confirms each change. If something goes wrong, it says so in red and your change
              isn't kept.
            </li>
          </>
        )}
      </ul>

      <h3>Selecting orders and adding up pieces</h3>
      <p>Select orders like rows in a spreadsheet. The selected rows turn green and a bar at the bottom adds up their pieces.</p>
      <div className="table-wrap">
        <table className="static">
          <thead>
            <tr>
              <th>To</th>
              <th>Do this</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td className="strong">Select one order</td>
              <td>Click its row{factory ? ", anywhere but the Production list or the date" : ""}.</td>
            </tr>
            <tr>
              <td className="strong">Select several in a row</td>
              <td>
                Click the first one and drag down or up, or click the first one, then hold <kbd>Shift</kbd> and click the last.
              </td>
            </tr>
            <tr>
              <td className="strong">Add or remove one</td>
              <td>
                Hold <kbd>Ctrl</kbd> (<kbd>Cmd</kbd> on a Mac) and click it.
              </td>
            </tr>
            <tr>
              <td className="strong">Clear the selection</td>
              <td>
                Click <Ui>Clear</Ui> in the bar, or press <kbd>Esc</kbd>.
              </td>
            </tr>
            <tr>
              <td className="strong">Open an order</td>
              <td>
                Click its <strong>Margen order ID</strong>, or double-click its row.
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      <p className="muted small">Only orders you can see count: orders hidden by the search drop out of the total.</p>

      <h3>Archived and cancelled orders</h3>
      <p>
        A cancelled order is listed on <Link to="/archived-orders">Archived</Link>, under <em>Orders</em>.
        Once an order has shipped, MARGEN may also archive it; the order then leaves <Ui>Shipped</Ui> and moves there too. Only
        shipped orders are archived, and an archived order's statuses don't change until MARGEN unarchives it. It keeps its status, items and shipping
        details, and you can still open it, search for it and select it the same way. Archived orders don't count as open on
        your Dashboard. Only MARGEN archives orders and brings them back; ask them if you need one back.
      </p>
    </>
  );
}

function OrderPageSection({ factory }: { factory: boolean }) {
  if (!factory) {
    return (
      <>
        <p>
          Click an order's ID to open its page. Everything on it is read only. The link at the top goes back to the page it's
          listed on, such as <Ui>← Received &amp; ready</Ui>. An archived order also shows <em>Archived</em> and the date under its ID.
        </p>
        <ul>
          <li>
            <strong>Order details</strong>: the order status, the production status, its add-ons (e.g. Racer Jerseys: Hi-Vis),{" "}
            <em>Needed by</em> (the day the club needs the order in hand), the <em>Race</em> it&apos;s for, and the shipping details below.
          </li>
          <li>
            <strong>Order delivery</strong>: who receives the order, their phone, the delivery address and any shipping note. MARGEN
            fills them in and the factory ships there. If something has changed, contact MARGEN.
          </li>
          <li>
            <strong>Files</strong>: your order&apos;s artwork, once MARGEN adds it. Click <Ui>Download</Ui> to save a copy.
          </li>
          <li>
            <strong>Order items</strong>: each item, with a small picture of its front when MARGEN has added one, its size, the
            custom name printed on it if any, and its quantity, and the total number of pieces. If something looks wrong, contact
            MARGEN.
          </li>
          <li>
            <strong>Order amount</strong>: what your order costs, style by style, with the extras, before shipping, any discount
            MARGEN gives you, and the shipping cost and total once MARGEN adds it.
          </li>
        </ul>
        <ShippingFieldsTable factory={false} />
      </>
    );
  }
  return (
    <>
      <p>
        Click an order's ID to open its page. It has everything your factory needs to produce and ship it. The link at{" "}
        the top goes back to the page it's listed on, such as <Ui>← In production</Ui>. An archived order also shows{" "}
        <em>Archived</em> and the date under its ID.
      </p>
      <ul>
        <li>
          <strong>Production</strong>, at the top right: the current status is highlighted, next to the ones the order can move to. Click one to save it straight away.
        </li>
        <li>
          <strong>Order details</strong>: the IDs, the order status set by MARGEN and the production status.
        </li>
        <li>
          <strong>Order delivery</strong>: where to ship the order: the recipient, their phone, the delivery address and any shipping
          note. MARGEN fills them in; they're read only. If something is missing or looks wrong, contact MARGEN before shipping.
        </li>
        <li>
          <strong>Files</strong>: the order&apos;s <em>Artwork</em> from MARGEN, to download, and <em>Factory Files</em>, where
          you add the job sheet and any templates with <Ui>Add files</Ui>, or by dropping them on it (several at once is fine). MARGEN checks the job sheet against the order and
          approves it, which moves production to <em>Accepted</em>. Files can be large; keep the page open until they&apos;re added.
        </li>
        <li>
          <strong>Shipping</strong>: fill in or correct any of the four fields, then click <Ui>Save changes</Ui>. They're saved
          together. All four are optional; leave a field empty if you don't know it yet.
        </li>
        <li>
          <strong>Order items</strong>: each item, with a small picture of its front when there is one, its size and quantity,
          and the total number of pieces. A line with a{" "}
          <em>Custom name</em> is printed with that name on each of its pieces. This list is read only. If something looks
          wrong, contact MARGEN.
        </li>
      </ul>
      <ShippingFieldsTable factory />
    </>
  );
}

function ShippingFieldsTable({ factory }: { factory: boolean }) {
  const rows: [string, string][] = factory
    ? [
        ["Estimated shipping date", "The date you expect the order to leave the factory. Set it as soon as you know it and update it if it moves."],
        ["Actual shipping date", "The date the order actually left the factory."],
        ["Shipping method", "The carrier or way of shipping, for example DHL Express or sea freight."],
        ["Tracker", "The tracking number, or better, the full tracking link (starting with https://). A link becomes clickable for MARGEN and the club."],
      ]
    : [
        ["Estimated shipping date", "When the factory expects the order to leave. It can move while the order is being made."],
        ["Actual shipping date", "The date the order left the factory."],
        ["Shipping method", "The carrier or way of shipping, for example DHL Express or sea freight."],
        ["Tracker", "The tracking number, or a link you can click to follow the delivery on the carrier's site."],
      ];
  return (
    <>
      <h3>The shipping details</h3>
      <div className="table-wrap">
        <table className="static">
          <thead>
            <tr>
              <th>Field</th>
              <th>{factory ? "What to enter" : "What it tells you"}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(([field, text]) => (
              <tr key={field}>
                <td className="strong guide-nowrap">{field}</td>
                <td>{text}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {!factory && <p className="muted small">A field shows a dash until the factory fills it in.</p>}
    </>
  );
}

function StatusesSection({ audience }: { audience: Audience }) {
  const factory = audience === "factory";
  return (
    <>
      <h3>How an order moves</h3>
      <p>Every order has two statuses. This is how they move, and where one changes the other.</p>
      <StatusFlow audience={audience} />

      <h3>{factory ? "Production status: yours to update" : "Production status: updated by the factory"}</h3>
      <p>
        {factory
          ? "Move each order along as production progresses, one step at a time, with the main button at the top of the order (Move to Sewing, Mark shipped…). The Production status menu beside it goes back a step to correct a mistake."
          : "The factory moves each order along these steps as the work progresses."}
      </p>
      <ol className="guide-flow" aria-label="Production steps">
        <li>
          <ProductionBadge status={null} />
        </li>
        {Object.keys(PRODUCTION_STATUSES).map((s) => (
          <li key={s}>
            <ProductionBadge status={s} />
          </li>
        ))}
      </ol>
      <p className="muted small">
        When MARGEN assigns an order to {factory ? "your factory" : "a factory"}, production starts at <em>Not started</em>.{" "}
        {factory
          ? "Set it to Received when you get it, then Accepted once you've checked it and agreed to make it."
          : "The factory sets it to Received when it gets the order, then Accepted once it has agreed to make it."}{" "}
        Production moves one step at a time, in this order: the menu offers only the next step, or the one before to undo a mistake.
      </p>

      <h3>Order status: set by MARGEN</h3>
      <p>
        The order status tells you where the order stands for MARGEN, and decides which page it's listed on. Two changes
        happen on their own: assigning the order to a factory moves it to <em>In production</em>, and setting production to{" "}
        <em>Shipped</em> marks the order <em>Shipped</em> too (taking production back off Shipped puts it back to{" "}
        <em>In production</em>). Statuses follow the flow one step at a time, for everyone: a new order starts as{" "}
        <em>Received</em>, MARGEN marks it <em>Ready for prod</em>, then assigns a factory. An order can be cancelled until it ships; a shipped or
        cancelled order's status doesn't change any more.
      </p>
      <div className="table-wrap">
        <table className="static">
          <thead>
            <tr>
              <th>Status</th>
              <th>What it means for you</th>
              <th>Listed on</th>
            </tr>
          </thead>
          <tbody>
            {Object.keys(ORDER_STATUSES).map((s) => (
              <tr key={s}>
                <td>
                  <OrderBadge status={s} />
                </td>
                <td>{ORDER_STATUS_MEANINGS[audience][s]}</td>
                <td className="guide-nowrap">{pageLabel(orderListOf({ order_status: s, archived_at: null }))}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}

function ContactsSection({ factory, yours }: { factory: boolean; yours: string }) {
  return (
    <>
      <p>
        Click {factory ? <Link to="/my-factory">My factory</Link> : <Link to="/my-organization">My organization</Link>} in the menu to see the
        people at {yours} that MARGEN keeps in touch with;
        they don't need a Dashboard account. One of them <strong>gets the emails</strong>: an email{" "}
        {factory ? "when an order is assigned to your factory" : "when one of your orders ships"}.
      </p>
      {factory && (
        <p>
          <Link to="/my-factory">My factory</Link> also shows your factory&apos;s details at the top. <Ui>Edit</Ui> there changes
          its description and address, where MARGEN sends samples and paperwork. Its name is set by MARGEN. Below them,
          <Ui>Add contact</Ui> adds someone to your factory&apos;s contacts.
        </p>
      )}
      {!factory && (
        <p>
          If you look after several organizations, <Link to="/my-organization">My organization</Link> shows each one in turn, with
          its details, where its orders ship and its contacts. Your order lists show all their orders together, with an{" "}
          <Ui>Organization</Ui> column, and <Ui>Submit an order</Ui> asks which organization the order is for. To be added to
          another organization, ask MARGEN.
        </p>
      )}
      <ul>
        <li>
          <Ui>Add contact</Ui>: enter a first name, a last name and, so they can get emails, an email address, then click{" "}
          <Ui>Add contact</Ui>. The first contact gets the emails automatically.
        </li>
        <li>
          <Ui>Give them the emails</Ui>: makes someone else the one who gets the emails. Only one person gets them at a time.
        </li>
        <li>
          <Ui>Edit</Ui> changes a contact's name or email. <Ui>Remove</Ui> takes them off your contacts, after asking you to
          confirm. If you remove the person who gets the emails, choose someone else.
        </li>
        <li>A line under the list says who gets {yours}'s emails, or why nobody does.</li>
        {!factory && (
          <li>
            <em>Orders ship to</em>, above the list, shows where your orders are sent: your organization&apos;s address or one of your
            contacts&apos;. <Ui>Edit</Ui> chooses it and changes your organization&apos;s address. Your orders ship there unless
            MARGEN is told otherwise, so you don&apos;t need to give it again for each order.
          </li>
        )}
      </ul>
      <h3>The email</h3>
      {factory ? (
        <p>
          A few minutes after MARGEN assigns an order to your factory, the person who gets your emails is sent one titled{" "}
          <em>“New MARGEN order MG-1046 for Pacific Sportswear”</em> (with your order and factory). It shows the order's IDs,
          status, pieces and estimated shipping date, and its <Ui>Open the order</Ui> button takes you to the order's page.
        </p>
      ) : (
        <p>
          A few minutes after the factory marks one of your orders <em>Shipped</em>, the person who gets your emails is sent one titled{" "}
          <em>“Your MARGEN order MG-1046 has shipped”</em> (with your order's ID). It shows the pieces, the shipping date, the
          shipping method and the tracker, and its <Ui>See your order</Ui> button takes you to the order's page.
        </p>
      )}
      <p>
        If nobody gets the emails, or they have no email address, nobody at {yours} gets the email. The button
        opens the Dashboard; sign in first if you're asked to.
      </p>
    </>
  );
}

function NewOrderSection() {
  return (
    <>
      <p>
        To order more, click <Link to="/order">Submit an order</Link> on your Dashboard. Only signed-in clubs can send orders, so
        anyone at your organization who orders needs their own club account; ask MARGEN for one.
      </p>
      <ol className="guide-steps">
        <li>Check your organization, name and email, which are filled in for you, and add a phone number if you like.</li>
        <li>
          Under <em>When you need it</em>, give the day you need the order in hand. If it&apos;s for a race, type its name in <em>Race</em> and
          choose it. Not in the list? Click <Ui>Add a new event</Ui> and give its name, dates and place: MARGEN checks it, and
          plans the order around the race.
        </li>
        <li>
          Choose each item and its gender (Men, Women, Junior or Unisex), then its size (only the sizes it comes in: hats are One Size) and quantity, and add it. To print a name on a jersey, type it as the <em>Custom name</em>: each name
          gets its own line, so add one line per name. Ordering a lot? Click <Ui>Download the order template</Ui>: it has a sheet per style (Racer Jerseys, Hats…). Fill in the
          quantities for each item and size, type <em>yes</em> beside each of the style&apos;s add-ons you want, and add one row per name on its{" "}
          <em>Names</em> sheet, with its quantity (a row without one isn't ordered), then upload it.
        </li>
        <li>
          Under <em>Add-ons and price</em>, each style in your order shows the add-ons you can choose for it, such as Hi-Vis or
          Heavyweight for Racer Jerseys: a ticked one is added to every piece of that style. The price updates as you go. The
          price per piece depends on the number of pieces in the whole order, and a personalized name adds to each piece that has one. Shipping is added later, once it's known. Prices are in your
          organization&apos;s currency (US or Hong Kong dollars), shown on <em>My organization</em>.
        </li>
        <li>Add anything MARGEN should know: deadlines, colors, numbers to print…</li>
        <li>
          Click <Ui>Send order</Ui>.
        </li>
      </ol>
      <p>
        MARGEN confirms the order by email. Once they've turned your request into an order, it appears on <Ui>Received &amp; ready</Ui> as{" "}
        <em>Received</em> or <em>Ready for prod</em>.
      </p>
    </>
  );
}

function TasksSection() {
  return (
    <>
      <p>
        MARGEN can give you tasks: things to do, like sending a photo or checking a size. Each new one also arrives by email.{" "}
        <Ui>Tasks</Ui> in the menu lists yours: switch to <em>My tasks</em> to see them by when they're due, and the number beside it is how many aren't done yet.
        A task's details can include pictures, such as a photo of a print or a screenshot: open the task to see them.
      </p>
      <ul>
        <li>Click the round tick in front of a task when it's done. Done tasks fold away under <em>Completed</em>.</li>
        <li>
          Click a task to open its page: what MARGEN asked, the order it's about, and its notes. Set it to{" "}
          <em>In progress</em> while you work on it, and add a note to answer a question or say what's left. MARGEN sees it
          straight away. <em>History</em> at the bottom shows every change to the task, such as its status or due date, and who made it.
        </li>
        <li>
          Some tasks are part of a MARGEN project. <Ui>Projects</Ui> in the menu lists the projects you have a task in: open one
          to see what it&apos;s about, your tasks in it, and your factory&apos;s orders in it.
        </li>
        <li>
          <strong>Your own projects:</strong> <Ui>Add</Ui> on <Ui>Projects</Ui> starts a project for your factory, with a name,
          a due date, a description and labels. Everyone at your factory sees it and can change it, and MARGEN sees it too.
          On its page, <Ui>Add task</Ui> gives a task to you, a colleague at your factory, or someone at MARGEN; notes and
          history are there too. Only MARGEN can delete a project.
        </li>
      </ul>
    </>
  );
}

function HabitsSection() {
  return (
    <ol className="guide-steps">
      <li>
        <strong>When an order arrives</strong>, set production to <em>Received</em>. Check its items and sizes, set production to{" "}
        <em>Accepted</em>, and set an estimated shipping date as soon as you can.
      </li>
      <li>
        <strong>As work moves on</strong>, update the production status at each stage, the same day if possible.
      </li>
      <li>
        <strong>If the date slips</strong>, change the estimated shipping date straight away, so MARGEN and the club aren't
        surprised.
      </li>
      <li>
        <strong>When the order ships</strong>, first enter the shipping method and the tracking link on the order's
        page and click <Ui>Save changes</Ui>: production can't be set to <em>Shipped</em> without them. Then set
        production to <em>Shipped</em>; the order moves to <Ui>Shipped</Ui> by itself, and the actual shipping date is
        set to that day if you haven't entered it.
      </li>
      <li>
        <strong>Once a week</strong>, go through <Ui>Received &amp; ready</Ui> and <Ui>In production</Ui> and make sure every open order is
        up to date.
      </li>
      <li>
        <strong>When someone joins or leaves</strong>, update the contacts on My factory or My organization, so MARGEN's emails reach the right person.
      </li>
    </ol>
  );
}

function QuestionsSection({ factory, yours }: { factory: boolean; yours: string }) {
  const faq: [string, ReactNode][] = [
    [
      "I can't sign in.",
      <>
        Check the email address, then use <Ui>Forgot your password?</Ui> to set a new password. If you still can't sign in, ask
        your MARGEN contact to check your account.
      </>,
    ],
    [
      "The link in the password email says it isn't valid.",
      "Links only work once, for a limited time, and in the browser where you asked for them. Request a new one from the sign-in page and open it in that same browser.",
    ],
    [
      `I see “Your account isn't linked to ${factory ? "a factory" : "an organization"} yet”, or no orders at all.`,
      factory
        ? "Your account must be linked to your factory, and orders must be assigned to it. Both are done by MARGEN. Contact them if you expect to see orders."
        : "Your account must be linked to your organization by MARGEN. Contact them if you expect to see orders.",
    ],
    [
      `An order disappeared from my list.`,
      <>
        Look in <Ui>Archived</Ui>: MARGEN may have archived or cancelled it. MARGEN may also have changed its order status, which moves it
        to another page. Also check that the search box is empty.{factory ? " Otherwise MARGEN may have assigned it to another factory; contact them if that's unexpected." : ""}
      </>,
    ],
    ["An order moved to another page.", "MARGEN changed its order status, for example from Ready for prod to In production. Each status is listed on its own page."],
    [
      `Nobody at ${yours} gets MARGEN's emails.`,
      <>
        Open <Ui>{factory ? "My factory" : "My organization"}</Ui> and check that one contact <em>Gets the emails</em> and has an email address. Also check your spam
        folder.
      </>,
    ],
    ...(factory
      ? ([
          [
            "A red message says my change “wasn't changed. You may not have permission.”",
            "The change wasn't saved, usually because the order is no longer assigned to your factory. Reload the page; if it keeps happening, contact MARGEN.",
          ],
        ] as [string, ReactNode][])
      : ([
          ["The shipping date or tracker is missing.", "The factory fills them in as the order progresses. If the order should have shipped, contact MARGEN."],
          ["I want to change an order.", "Contact MARGEN: only they can change an order's items, sizes or quantities."],
        ] as [string, ReactNode][])),
    ...(factory ? ([["An item, size or quantity is wrong.", "Only MARGEN can change the items on an order. Tell them what needs fixing."]] as [string, ReactNode][]) : []),
    [
      "A page shows “Something went wrong on this page”.",
      <>
        Click <Ui>Reload</Ui>, or open another page from the menu. The problem is reported to MARGEN automatically. If it keeps
        happening, report it on <Ui>Bugs &amp; suggestions</Ui>, saying what you were doing.
      </>,
    ],
    [
      "Something in the app doesn't work.",
      <>
        Open <Ui>Bugs &amp; suggestions</Ui> under <em>Help</em>, at the foot of the menu. It opens over the page you&apos;re on, so nothing you were typing there is lost. Give it a title and say what happened, and add
        screenshots if they help (up to 5; you can paste them, or add more on the report later). The page you were on, the
        app&apos;s version and your browser are added for you. MARGEN gets an email. If they have a question,
        you get an email and the report shows <em>Waiting for you</em>: answer with a note on the report. When it&apos;s fixed,
        you get an email saying what was done. If it still isn&apos;t right, click <Ui>Reopen</Ui> and say what&apos;s still
        wrong. Only you and MARGEN see your reports.
      </>,
    ],
    [
      "I'd like the app to do something new.",
      <>
        Open <Ui>Bugs &amp; suggestions</Ui> under <em>Help</em> and choose <Ui>Suggest a feature</Ui>. Say what you&apos;d like
        and how it would help, with screenshots if they help. MARGEN gets an email, and you follow it like a bug report: a
        question from MARGEN, or the news that it&apos;s done, comes by email.
      </>,
    ],
    ["Can I use it on my phone?", "Yes. Open the same address in your phone's browser. The menu opens from the Menu button at the top, and each list shows its rows as cards."],
    [
      "The screen is too bright or too dark.",
      `Click the sun or moon button next to ${factory ? "Factory" : "Club"} at the bottom of the menu (at the top on a phone) to switch between light and dark mode.`,
    ],
  ];
  return (
    <>
      <dl className="guide-faq">
        {faq.map(([q, a]) => (
          <div key={q}>
            <dt>{q}</dt>
            <dd>{a}</dd>
          </div>
        ))}
      </dl>
      <p className="guide-tip">
        <strong>Need help?</strong> Contact your MARGEN account manager for anything about your account, your orders or this
        guide.
      </p>
    </>
  );
}
