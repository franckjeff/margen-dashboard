import type { ReactNode } from "react";
import { Link } from "react-router";
import { Ui } from "./GuideUi";

// The rest of the factory and club guides: the account, signing in, the Dashboard, contacts, tasks and questions.

export function AccountSection({ factory }: { factory: boolean }) {
  return (
    <>
      <p>
        {factory
          ? "The MARGEN Dashboard is where MARGEN shares custom orders with its factories. With a Factory account you see the orders assigned to your factory and tell MARGEN, and the club, how each one is progressing."
          : "The MARGEN Dashboard is where you follow your organization's custom orders with MARGEN: their status, when they ship and what's in them."}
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
                  Move each order along: <strong>accept</strong> it, start production, then mark it shipped.
                </li>
                <li>
                  See where to ship it: the recipient, their phone, the delivery address and any shipping note.
                </li>
                <li>
                  Give the date you expect it to leave, under <strong>Shipping</strong>.
                  Marking it Shipped asks for the actual shipping date (today to start with), the shipping method and the
                  tracker.
                </li>
              </>
            ) : (
              <>
                <li>Follow each order's status.</li>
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
            <li>{factory ? "Sending you orders, approving your job sheet or PI and your artwork, and cancelling orders." : "Checking your order, sending it to a factory and cancelling it."}</li>
            <li>Archiving orders.</li>
            {factory ? (
              <>
                <li>Club names and details, which you don't see.</li>
                <li>Orders of other factories, which you don't see.</li>
              </>
            ) : (
              <>
                <li>The shipping details, which the factory updates.</li>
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
            the order: clubs follow when their orders are made and shipped in this Dashboard. Keep them accurate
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
        Your menu has <Ui>Dashboard</Ui>, your home page; {!factory && <><Ui>New orders</Ui>, </>}<Ui>In production</Ui>, <Ui>Shipped</Ui> and{" "}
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

export function SignInSection() {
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

export function DashboardSection({ factory, yours }: { factory: boolean; yours: string }) {
  return (
    <>
      <p>
        The Dashboard opens when you sign in. Under the greeting it says what&apos;s waiting for you
        {factory ? "" : <>, and <Ui>Submit an order</Ui> at the top starts a new order</>}. A quote of the day is at the bottom.
      </p>
      {factory ? (
        <>
          <p>
            <strong>Needs you</strong> lists what&apos;s waiting for you: the orders where it&apos;s your turn (a job sheet, PI or artwork to
            add, production to start, or a shipping date to give), then your late tasks and your next ones. Click an
            order&apos;s button to open it. Tick a task&apos;s circle to mark it done, or click its title to open it.
          </p>
          <p>
            <strong>Your orders</strong> shows how many of {yours}&apos;s orders are at each step, from{" "}
            <em>Sent to factory</em> to <em>Shipped</em>. Click one to open those orders.
          </p>
          <p>
            <strong>Notes</strong> lists the newest notes MARGEN added to {yours}&apos;s orders, each with a link to its order.
            Click <Ui>Reply</Ui> to answer it on the order&apos;s page, or the <Ui>×</Ui> beside one to hide it from your
            Dashboard; it stays on the order.
          </p>
        </>
      ) : (
        <p>
          <strong>Your orders</strong> shows each order being worked on and how far it is. <strong>Needs you</strong> shows any
          question MARGEN asked about something you reported.
        </p>
      )}
      <p>
        To arrange your Dashboard your way, click <Ui>Customize</Ui> at the top. Drag each section by its bar, or use the arrows;
        <Ui>Remove</Ui> the ones you don&apos;t need, and add them back under <em>Add a section</em>; and move any to the{" "}
        <Ui>Right column</Ui> or back. Click <Ui>Done</Ui> to keep it. Your layout follows you to any device, and{" "}
        <Ui>Reset to usual</Ui> brings back the usual one.
      </p>
    </>
  );
}

export function ContactsSection({ factory, yours }: { factory: boolean; yours: string }) {
  return (
    <>
      <p>
        Click {factory ? <Link to="/my-factory">My factory</Link> : <Link to="/my-organization">My organization</Link>} in the menu to see
        your current orders, how far each one is, and the people at {yours} that MARGEN keeps in touch with;
        they don't need a Dashboard account. One of them <strong>gets the emails</strong>: an email{" "}
        {factory ? "when an order is sent to your factory" : "when one of your orders ships"}.
      </p>
      {factory && (
        <p>
          <Link to="/my-factory">My factory</Link> starts with the orders you&apos;re working on, in amber when it&apos;s your turn, then your factory&apos;s details. <Ui>Edit</Ui> there changes
          its description and address, where MARGEN sends samples and paperwork. Its name is set by MARGEN. Below them,
          <Ui>Add contact</Ui> adds someone to your factory&apos;s contacts.
        </p>
      )}
      {!factory && (
        <p>
          If you look after several organizations, <Link to="/my-organization">My organization</Link> shows each one in turn, with
          its current orders, its details, where its orders ship and its contacts. Your order lists show all their orders together, with an{" "}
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

export function TasksSection() {
  return (
    <>
      <p>
        MARGEN can give you tasks: things to do, like sending a photo or checking a size. Each new one also arrives by email.{" "}
        <Ui>Tasks</Ui> in the menu lists yours by when they're due, and the number beside it is how many aren't done yet.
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

export function HabitsSection() {
  return (
    <ol className="guide-steps">
      <li>
        <strong>When an order arrives</strong>, check its items and sizes, then click <Ui>Add job sheet</Ui> or{" "}
        <Ui>Add PI</Ui>, with your order ID and an estimated shipping date.
      </li>
      <li>
        <strong>When MARGEN approves it</strong>, the order says <em>Accepted</em>: click <Ui>Add artwork</Ui>.
      </li>
      <li>
        <strong>When MARGEN approves the artwork</strong>, click <Ui>Start production</Ui> the day you start.
      </li>
      <li>
        <strong>If the date slips</strong>, change the estimated shipping date straight away, so MARGEN and the club aren't
        surprised.
      </li>
      <li>
        <strong>When the order ships</strong>, click <Ui>Mark shipped</Ui> and give the shipping method and the tracking link. The
        club gets an email with them.
      </li>
      <li>
        <strong>Once a week</strong>, go through <Ui>In production</Ui> and make sure every open order is
        up to date.
      </li>
      <li>
        <strong>When someone joins or leaves</strong>, update the contacts on My factory or My organization, so MARGEN's emails reach the right person.
      </li>
    </ol>
  );
}

export function QuestionsSection({ factory, yours }: { factory: boolean; yours: string }) {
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
        ? "Your account must be linked to your factory, and orders must be sent to it. Both are done by MARGEN. Contact them if you expect to see orders."
        : "Your account must be linked to your organization by MARGEN. Contact them if you expect to see orders.",
    ],
    [
      `An order disappeared from my list.`,
      <>
        Look in <Ui>Archived</Ui>: MARGEN may have archived or cancelled it. Its status may also have changed, which moves it
        to another page. Also check that the search box is empty.{factory ? " Otherwise MARGEN may have sent it to another factory; contact them if that's unexpected." : ""}
      </>,
    ],
    ["An order moved to another page.", "Its status changed, for example when it shipped. Each stage is listed on its own page."],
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
