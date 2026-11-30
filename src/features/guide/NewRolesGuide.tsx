import type { ReactNode } from "react";
import { Ui, type Section } from "./GuideUi";

// The guide for Dealer, Athlete, Marketing and Designer accounts, while MARGEN decides what they'll see: the menu, the
// Dashboard, signing in and reporting problems. It grows as these accounts get pages of their own.
export function newRolesGuideSections(signIn: ReactNode): Section[] {
  return [
    { id: "account", title: "Your account", body: <AccountSection /> },
    { id: "sign-in", title: "Signing in and your password", body: signIn },
    { id: "dashboard", title: "The Dashboard", body: <DashboardSection /> },
    { id: "questions", title: "Questions and problems", body: <QuestionsSection /> },
  ];
}

function AccountSection() {
  return (
    <>
      <p>
        The MARGEN Dashboard is where MARGEN works on custom orders with its clients and factories. Your account is new: MARGEN
        is still setting up what it shows you, and more pages will appear in your menu as they do.
      </p>
      <h3>The menu</h3>
      <p>
        For now your menu has <Ui>Dashboard</Ui>, your home page, and, under <em>About this app</em>, this <Ui>User guide</Ui>{" "}
        and <Ui>Bug reports</Ui>, to tell MARGEN when something in the app doesn&apos;t work. At the bottom you&apos;ll find
        your email, your access level, a button that switches between light and dark mode, and the links{" "}
        <Ui>Change password</Ui> and <Ui>Sign out</Ui>.
      </p>
      <p>
        On a computer, double-click the menu&apos;s background to fold it into a thin strip, and click the strip to open it
        again. On a phone, your email and those buttons are at the top, and the menu opens from the <Ui>Menu</Ui> button.
        The Dashboard works in any modern web browser; there&apos;s nothing to install.
      </p>
    </>
  );
}

function DashboardSection() {
  return (
    <>
      <p>
        The Dashboard opens when you sign in. It greets you with a quote of the day, and has your <strong>Scrapbook</strong>: a
        private page for notes and reminders. It saves itself a moment after you stop typing, and nobody else can read it,
        not even MARGEN admins.
      </p>
      <p>
        To arrange it your way, click <Ui>Customize</Ui> at the top: drag each section by its bar, hide the ones you don&apos;t
        need, or set any to <Ui>Half width</Ui>. Click <Ui>Done</Ui> to keep it. <Ui>Reset to usual</Ui> brings back the
        usual layout.
      </p>
    </>
  );
}

function QuestionsSection() {
  const faq: [string, ReactNode][] = [
    ["When will I see more?", "MARGEN is deciding what each kind of account sees. New pages appear in your menu as soon as they're opened to you; there's nothing to do on your side."],
    [
      "Something in the app doesn't work.",
      <>
        Open <Ui>Bug reports</Ui> under <em>About this app</em> in the menu and click <Ui>Report a bug</Ui>. Give it a title and
        say what happened; the page you were on, the app&apos;s version and your browser are added for you. MARGEN gets an
        email. If they have a question, you get an email and the report shows <em>Waiting for you</em>: answer with a note on
        the report. When it&apos;s fixed, you get an email saying what was done. Only you and MARGEN see your reports.
      </>,
    ],
    [
      "A page shows “Something went wrong on this page”.",
      <>
        Click <Ui>Reload</Ui>, or open another page from the menu. The problem is reported to MARGEN automatically. If it keeps
        happening, report it on <Ui>Bug reports</Ui>.
      </>,
    ],
    ["The screen is too bright or too dark.", "Click the sun or moon button next to your access level at the bottom of the menu (at the top on a phone)."],
  ];
  return (
    <dl className="guide-faq">
      {faq.map(([q, a]) => (
        <div key={q}>
          <dt>{q}</dt>
          <dd>{a}</dd>
        </div>
      ))}
    </dl>
  );
}
