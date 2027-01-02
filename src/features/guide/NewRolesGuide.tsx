import type { ReactNode } from "react";
import { Ui, type Section } from "./GuideUi";
import { SocialGuide } from "./SocialGuide";

// The guide for Dealer, Athlete, Marketing and Designer accounts: the menu, the Dashboard, signing in and reporting
// problems. It grows as these accounts get pages of their own: Marketing accounts also have the Athletes page, Athlete
// accounts their own athlete page, all but Designers have Events, all have My tasks, all but Athletes have Projects (all but Athletes
// create tasks), all but Athletes have Availability, and Designers a section on how their design work comes and goes.
export type NewRolesGuide = "designer" | "marketing" | "athlete" | "dealer";
export function newRolesGuideSections(signIn: ReactNode, kind: NewRolesGuide = "designer"): Section[] {
  const marketing = kind === "marketing";
  const designer = kind === "designer";
  return [
    { id: "account", title: "Your account", body: <AccountSection kind={kind} /> },
    { id: "sign-in", title: "Signing in and your password", body: signIn },
    { id: "dashboard", title: "The Dashboard", body: <DashboardSection team={marketing || designer} scrapbook={marketing || kind === "dealer"} /> },
    ...(marketing ? [{ id: "athletes", title: "Athletes", body: <AthletesSection /> }] : []),
    ...(marketing ? [{ id: "my-athlete", title: "If you're an athlete too", body: <MarketingAthleteSection /> }] : []),
    ...(marketing ? [{ id: "calls", title: "Calls", body: <CallsSection /> }] : []),
    ...(marketing ? [{ id: "social", title: "Social calendar", body: <SocialGuide approves={false} /> }] : []),
    ...(kind === "athlete" ? [{ id: "my-athlete", title: "Your athlete page", body: <MyAthleteSection /> }] : []),
    ...(!designer ? [{ id: "events", title: "Events", body: <EventsSection kind={kind} /> }] : []),
    ...(designer ? [{ id: "design-work", title: "Your design work", body: <DesignWorkSection /> }] : []),
    { id: "tasks", title: "My tasks", body: <TasksSection creates={kind !== "athlete"} marketing={marketing} kind={kind} /> },
    ...(kind !== "athlete" ? [{ id: "projects", title: "Projects", body: <ProjectsSection marketing={marketing} /> }] : []),
    ...(kind !== "athlete" ? [{ id: "availability", title: "Availability", body: <AvailabilitySection /> }] : []),
    { id: "questions", title: "Questions and problems", body: <QuestionsSection kind={kind} /> },
  ];
}

function AccountSection({ kind }: { kind: NewRolesGuide }) {
  const marketing = kind === "marketing";
  const athlete = kind === "athlete";
  const designer = kind === "designer";
  return (
    <>
      {designer ? (
        <p>
          The MARGEN Dashboard is where MARGEN works on custom orders with its clubs and factories. As a designer, you see the
          design work MARGEN gives you: your tasks, and the projects they&apos;re part of. Orders, prices and clients stay with
          MARGEN&apos;s team.
        </p>
      ) : (
        <p>
          The MARGEN Dashboard is where MARGEN works on custom orders with its clubs and factories. Your account is new: MARGEN
          is still setting up what it shows you, and more pages will appear in your menu as they do.
        </p>
      )}
      <h3>The menu</h3>
      <p>
        For now your menu has <Ui>Dashboard</Ui>, your home page,{" "}
        {marketing && (
          <>
            <Ui>Calls</Ui>, your calls with people, <Ui>Athletes</Ui>, <Ui>Events</Ui> and <Ui>Social calendar</Ui> under <em>Marketing</em>,{" "}
          </>
        )}
        {athlete && (
          <>
            <Ui>My athlete page</Ui>, with your details as MARGEN keeps them,{" "}
          </>
        )}
        {!designer && !marketing && (
          <>
            <Ui>Events</Ui>, the races,{" "}
          </>
        )}
        {(marketing || designer) && (
          <>
            <Ui>Projects</Ui>, the projects you&apos;re part of, <Ui>Tasks</Ui>, the tasks MARGEN gives you,
            {marketing && (
              <>
                {" "}
                and <Ui>Availability</Ui>, to find a time to meet,
              </>
            )}{" "}
            under <em>My work</em>,{" "}
          </>
        )}
        and, under <em>Help</em> at the foot of the menu, this <Ui>User guide</Ui>,{" "}
        {(marketing || athlete || designer) && (
          <>
            <Ui>What&apos;s new</Ui>, which lists what changes for you in each version,{" "}
          </>
        )}
        and <Ui>Bugs &amp; suggestions</Ui>, to tell MARGEN when something in the app doesn&apos;t work, or suggest something new. At the bottom you&apos;ll find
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

// `team`: Marketing and Designers, who also have Mentions and Notes on their Dashboard.
function DashboardSection({ team, scrapbook }: { team: boolean; scrapbook: boolean }) {
  return (
    <>
      <p>
        The Dashboard opens when you sign in. <strong>Needs you</strong> lists what&apos;s waiting for you
        {team ? ": notes you're tagged in, designs to change or review, " : ": "}your late tasks, then your next ones. Tick a
        task&apos;s circle to mark it done, or click its title to open it. <strong>Coming up</strong> shows what&apos;s next on
        your calendar.
        {scrapbook && (
          <>
            {" "}
            Your <strong>Scrapbook</strong> is a private page for notes and reminders, with bold, italics, lists and links. It
            saves itself a moment after you stop typing, and nobody else can read it, not even MARGEN admins.
          </>
        )}
      </p>
      {team && (
        <>
      <p>
        <strong>Mentions</strong>, the first part of Needs you, lists the notes someone tagged you in, newest first, with a link to each. Click{" "}
        <Ui>Done</Ui> to take one off. You also get an email for each. To tag someone yourself, type <Ui>@</Ui> in a Notes
        box and pick their name: the list only shows people who can read that note.
      </p>
      <p>
        <strong>Notes</strong> lists the newest notes others added on the pages you can see, newest first, with a link to
        each page. Click the <Ui>×</Ui> beside one to hide it from your Dashboard; it stays where it was written.
      </p>
      <p>
        To answer a note in either list, click <Ui>Reply</Ui>: the page it&apos;s on opens with its Notes box ready, and the
        note&apos;s author already tagged so they get an email. Your answer shows there, just above their note.
      </p>
        </>
      )}
      <p>
        To arrange it your way, click <Ui>Customize</Ui> at the top: drag each section by its bar, <Ui>Remove</Ui> the ones you
        don&apos;t need (add them back under <em>Add a section</em>), and move any to the <Ui>Right column</Ui> or back. Click <Ui>Done</Ui> to keep it. <Ui>Reset to usual</Ui> brings back the
        usual layout.
      </p>
    </>
  );
}

function CallsSection() {
  return (
    <>
      <p>
        <Ui>Calls</Ui> lists the calls MARGEN schedules or has had, upcoming ones first. Click <Ui>Add</Ui> to add one with its
        title, date and time, and optionally its topic, a summary and the transcript (paste it in, with bold, lists and
        links if you like). The list shows who created each call. Open a call to see everything about it, and click{" "}
        <Ui>Edit</Ui> to change it, for example to mark it done and paste the transcript. While editing, add pictures to the
        transcript with <Ui>Picture</Ui>, or paste or drop them in: only people who can see the call see them. Take one out
        and save, and it&apos;s deleted for good.
      </p>
      <p>
        On a call&apos;s page, add the people on it: type a name in <Ui>Find a contact</Ui>, choose them, and click{" "}
        <Ui>Add to call</Ui>. Athletes are there too. If they&apos;re not in contacts yet, click <Ui>Someone new…</Ui> and
        choose their club or factory, so MARGEN&apos;s contacts stay tidy. Nothing is sent to the people on a call. Only
        MARGEN admins and Marketing users see calls, and they all see every call, whoever created it.
      </p>
    </>
  );
}

function AthletesSection() {
  return (
    <>
      <p>
        <Ui>Athletes</Ui> lists every athlete MARGEN works with, in sections: Hawaiians, then Tahitians, then Fijians, then other
        Americans, each with their flag and age. Type in the search box to find one, and click a column heading to sort
        within each section. Click a name to open the athlete&apos;s page.
      </p>
      <p>
        An athlete&apos;s page starts with who they are and whether they&apos;re an active or former MARGEN athlete. Then comes their
        season: a dot for each event they go to, by month, with the next one highlighted. Point at a dot to see its name, or
        click it to open the event. Under it are their kit, contact details, and clubs and sponsors. The page also has
        their <em>Events</em>, where <Ui>Add an event</Ui> adds one, their <em>Calls</em>, and their <em>History</em>: every
        change to their details and every event added or removed, with when and who made it.
      </p>
      <p>
        Each athlete can have a profile photo, always square. On their page, click <Ui>Add photo</Ui>, move and zoom the photo
        in the frame, then click <Ui>Save photo</Ui>. <Ui>Change photo</Ui> and <Ui>Remove photo</Ui> are there once they have one. MARGEN
        and the athlete see the photo; other athletes see only a small copy, on events the athlete is going to.
      </p>
      <p>
        To add an athlete, click <Ui>Add</Ui> on the list. To change one, open their page and click <Ui>Edit details</Ui>. Athletes
        can&apos;t be deleted from your account: ask a MARGEN admin.
      </p>
      <h3>Notes</h3>
      <p>
        Each athlete&apos;s page has their notes, newest first, with who wrote each one. Type in the box and press Enter to
        add one (Shift+Enter starts a new line). MARGEN admins get an email about each note you add. You can delete your own
        notes with the <Ui>×</Ui> beside them.
      </p>
    </>
  );
}

// For a Marketing user who also races: what linking their account to an athlete adds.
function MarketingAthleteSection() {
  return (
    <>
      <p>
        If you race too, a MARGEN admin can link your account to your athlete page. You keep everything you see as Marketing,
        with the same sign-in, and get <Ui>My athlete page</Ui> in the menu: your details, photo and season.
      </p>
      <p>
        On <Ui>Events</Ui> you can then click <Ui>I&apos;m going</Ui> or <Ui>I&apos;m not going</Ui> for yourself, and choose{" "}
        <em>Only my events</em> in the athletes filter.
      </p>
    </>
  );
}

function MyAthleteSection() {
  return (
    <>
      <p>
        <Ui>My athlete page</Ui> shows your details as MARGEN keeps them: your name, where you&apos;re from, your date of
        birth, how to reach you and where to deliver your kit, your sizes, what goes on your jersey, and your clubs and
        sponsors. Click <Ui>Edit</Ui> on any section to change them. Only your status is set by MARGEN. MARGEN links your account to your page; until they have, it says so.
      </p>
      <p>
        To add your profile photo, click <Ui>Add photo</Ui> and choose a JPEG, PNG, WebP or AVIF of at least 500 pixels (1080 or
        more looks best). Drag it and zoom until the square frame shows what you want, then click <Ui>Save photo</Ui>. You can{" "}
        <Ui>Change photo</Ui> or <Ui>Remove photo</Ui> at any time. MARGEN sees your photo; other athletes see only a small copy,
        on events you&apos;re going to.
      </p>
      <p>
        Your season at the top shows the events you&apos;re going to, with the next one highlighted. They&apos;re listed under{" "}
        <em>Events</em>: click <Ui>Add an event</Ui>, choose one and click <Ui>Add event</Ui>, or <Ui>Remove</Ui>{" "}
        one you&apos;re no longer going to.
      </p>
      <p>
        To change your details, click <Ui>Edit details</Ui>, make your changes and click <Ui>Save changes</Ui>. MARGEN&apos;s team
        sees your page too, and may update it.
      </p>
    </>
  );
}

function EventsSection({ kind }: { kind: NewRolesGuide }) {
  return (
    <>
      <p>
        <Ui>Events</Ui> lists the races, upcoming ones first, then past ones, each with when it is, where and how long it lasts. The line under the title says which is next. Click one to
        open it. To add a race that isn&apos;t there yet, click <Ui>Add</Ui> and give its name and start date, its end date
        if it lasts more than one day, and its region and country if you know them.
      </p>
      <p>
        The <Ui>Calendar</Ui> tab shows 2027 a month at a time. Click an event for its details
        {kind === "marketing" && " and to add or remove athletes"}
        {kind === "athlete" && " and to say whether you're going"}, or <Ui>+N more</Ui> to see everything on a busy day.
        {kind !== "dealer" && " An event athletes are going to is filled in, with how many; one with none is an outline."} The
        filters work in both views.
      </p>
      <p>
        {kind === "marketing"
          ? "You can edit any event. Events can't be deleted from your account: ask a MARGEN admin."
          : "You can edit the events you added; MARGEN edits the others. Events can't be deleted from your account: ask MARGEN."}
      </p>
      {kind === "marketing" && (
        <p>
          An event&apos;s page lists the athletes going to it. Choose an athlete and click <Ui>Add athlete</Ui>, or{" "}
          <Ui>Remove</Ui> one. You can also add events on an athlete&apos;s own page.
        </p>
      )}
      {kind === "athlete" && (
        <p>
          On an event&apos;s page, click <Ui>I&apos;m going</Ui> to add it to your athlete page, or <Ui>I&apos;m not going</Ui>{" "}
          to take it off; you can do the same in the list and the calendar. MARGEN and the other athletes see which events
          you&apos;re going to, and you see who else is going, so you can meet up. Athletes only see each other&apos;s names,
          home flags and small photos. To see your own races, choose <em>Only my events</em> in the athletes filter.
        </p>
      )}
    </>
  );
}

function TasksSection({ creates, marketing, kind }: { creates: boolean; marketing: boolean; kind: string }) {
  return (
    <>
      {creates && (
        <p>
          {kind === "designer" ? (
            <>
              Click <Ui>Add task</Ui> on <Ui>Tasks</Ui> to make one:
            </>
          ) : (
            <>
              Click <Ui>Create a task</Ui> on your Dashboard, or <Ui>Add task</Ui> on <Ui>Tasks</Ui>, to make one:
            </>
          )} give it a title, who
          it&apos;s for, and if you like a due date, labels and details.{" "}
          {marketing
            ? "You can give it to anyone who has tasks, and put it in one of the projects you manage, or in none."
            : "It can be for you, or for an admin or Marketing user at MARGEN, who gets an email."}{" "}
          {marketing &&
            "A task you give to a Designer gets the Design label by itself, and asks for its OneDrive folder, among those an admin approved for them. When they send a version for review, the task comes back to you: approve it, which marks the task done, or ask for changes with a note and any screenshots. Edit, under your note, changes its words or removes its screenshots later. "}
          You can change or reassign the tasks you created; the <Ui>Given by me</Ui> tab on <Ui>Tasks</Ui> lists the ones you gave to
          someone else. To add one like a task you see, open it and click <Ui>Clone</Ui>: a new one opens with its details, for you to
          change and save. Its pictures and files stay on the original.
        </p>
      )}
      <p>
        Someone at MARGEN can give you a task, a to-do with a title, often a due date and some details. You get an email when they
        do. <Ui>My tasks</Ui> lists yours by when they&apos;re due: <em>Overdue</em>, <em>Today</em>, then later ones, with the
        ones you finished folded away under <em>Completed</em>. Your Dashboard lists the late ones and your next ones under <em>Needs you</em>. A task&apos;s details can include pictures: open the task to see them.
      </p>
      <p>
        Click the round tick beside a task to mark it done, or open it to set its status to <em>To do</em>,{" "}
        <em>In progress</em> or <em>Done</em>. On a task&apos;s page you can add a note, with pictures if you paste or drop them in the box, for example a question or an update,
        which the person who gave it reads. Its <em>History</em> shows every change to it, such as its status or due date, and who made it. Only an
        admin, or whoever manages its project, can change a task&apos;s title, date or details, or delete it.
      </p>
      <p>
        To see your tasks by project, click <Ui>Project</Ui> beside <em>Group by</em> on <Ui>My tasks</Ui>. Tasks in no project are
        listed last.
      </p>
    </>
  );
}

function ProjectsSection({ marketing }: { marketing: boolean }) {
  return (
    <>
      <p>
        A project gathers the tasks for one piece of work, such as a team kit launch, with a description and a due date.{" "}
        <Ui>Projects</Ui> lists the ones you&apos;re part of. When you have a task in a project, you see its details and your own
        tasks in it; its other tasks, notes and calls stay with the people who run it.
      </p>
      {marketing && (
        <>
          <p>
            You can start a project: click <Ui>Add</Ui> on <Ui>Projects</Ui>. You own the projects you start, and you see and
            change all of them: <Ui>Edit</Ui> its details, add tasks and give them to admins, Marketing, Designer, Athlete, Dealer or factory
            users, add notes, and put calls in it. Its <em>History</em> shows every change. An admin can also make you a{" "}
            <em>Delegate Admin</em> of a project, which lets you do the same on it. As its owner, you choose its Delegate
            Admins in the section of that name.
          </p>
          <p>
            You also see everyone else&apos;s projects and tasks: <Ui>Projects</Ui> lists them all, and the <Ui>All tasks</Ui> tab on
            Tasks shows every task. On a project you don&apos;t run you can read everything and add notes, but not change it or
            its tasks, apart from ticking off the ones you&apos;re given.
          </p>
          <p>
            You get an email when you&apos;re made a project&apos;s owner or Delegate Admin, when someone else adds a note to a
            project you run, and 3 days before it&apos;s due. Mark it <em>In progress</em> from its <Ui>Status</Ui> menu once work
            starts, <em>Done</em> when it&apos;s finished, and <em>Archived</em> to take it out of the list. Only an admin can delete a project or give it to
            someone else.
          </p>
          <p>
            Labels are coloured tags on projects and tasks, which everyone sees. On a project you run, and its tasks, choose
            them in the form; <Ui>New label</Ui> makes one with its colour. The <em>All labels</em> filter on Projects and Tasks
            shows only those with a label, and clicking a label opens its page, with every project and task that has it.
          </p>
        </>
      )}
    </>
  );
}

function QuestionsSection({ kind }: { kind: NewRolesGuide }) {
  const faq: [string, ReactNode][] = [
    kind === "designer"
      ? [
          "I can't add a task or change a task's details.",
          "Tasks and projects are set up by MARGEN. Add a note on the task to ask for a change, or for a new task, and the person who gave it to you will sort it out.",
        ]
      : ["When will I see more?", "MARGEN is deciding what each kind of account sees. New pages appear in your menu as soon as they're opened to you; there's nothing to do on your side."],
    [
      "Something in the app doesn't work.",
      <>
        Open <Ui>Bugs &amp; suggestions</Ui> under <em>Help</em>, at the foot of the menu. It opens over the page you&apos;re on, so nothing you were typing there is lost. Give it a title and
        say what happened, and add screenshots if they help (up to 5; you can paste them, or add more on the report later). The
        page you were on, the app&apos;s version and your browser are added for you. MARGEN gets an
        email. If they have a question, you get an email and the report shows <em>Waiting for you</em>: answer with a note on
        the report. When it&apos;s fixed, you get an email saying what was done. Only you and MARGEN see your reports.
      </>,
    ],
    [
      "I'd like the app to do something new.",
      <>
        Open <Ui>Bugs &amp; suggestions</Ui> under <em>Help</em> and choose <Ui>Suggest a feature</Ui>. Say what you&apos;d like
        and how it would help. MARGEN gets an email, and you follow it like a bug report.
      </>,
    ],
    [
      "A page shows “Something went wrong on this page”.",
      <>
        Click <Ui>Reload</Ui>, or open another page from the menu. The problem is reported to MARGEN automatically. If it keeps
        happening, report it on <Ui>Bugs &amp; suggestions</Ui>.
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

function AvailabilitySection() {
  return (
    <>
      <p>
        <Ui>Availability</Ui> helps you find a time to meet MARGEN&apos;s admins, Marketing, Designer and Dealer users, one person or a group, by call or in
        person. Pick how you can meet under <em>Mark your free times as</em> (<Ui>Call</Ui>, <Ui>In person</Ui> or <Ui>Either</Ui>),
        then drag across the grid to mark when you&apos;re free this week and the two after; drag over free times of that kind to
        clear them. It saves as you go, and everyone sees the grid in their own time zone.
      </p>
      <p>
        Under <em>Meet with</em>, add one person, several, or a whole group. Each half hour shows the initials of those who are
        free, on blue for a call, green for in person or purple for either. <em>Times that work</em> lists the times you&apos;re all
        free and how you could meet then. Click <Ui>Propose</Ui> next to one, give the meeting a title, choose <Ui>Call</Ui> or{" "}
        <Ui>In person</Ui> with the link or the place, then click <Ui>Propose</Ui>. It&apos;s booked straight away: everyone gets an
        email with a calendar invite and accepts or declines it under <em>Meetings</em> on their Availability page. Meetings you&apos;re going to show under <em>Coming up</em> on your Dashboard, and the person who proposed one can cancel it.
      </p>
      <p>
        Everyone who uses Availability sees everyone&apos;s free times, but only you can change yours, and a meeting is seen only by
        the people in it.
      </p>
    </>
  );
}

function DesignWorkSection() {
  return (
    <>
      <p>
        Your work comes to you as tasks, for example a jersey design for a club or a new logo, often inside a project that
        gathers everything for one club or launch. You get an email when you&apos;re given one, and it shows on your Dashboard under <em>Needs you</em>.
      </p>
      <p>
        Open the task to read what&apos;s needed and by when. Its details can hold pictures, such as the club&apos;s colours, its
        logo or a sketch, and files to download under the description. If something is missing or unclear, add a note on the task: the
        person who gave it to you reads it, and the conversation stays with the task.
      </p>
      <p>
        Set the task to <em>In progress</em> while you work on it. A task with the <em>Design</em> label also has <em>Design files</em>: its
        folder in MARGEN&apos;s OneDrive, with a folder for each version of your design (V1, V2, V3…).
      </p>
      <ol>
        <li>
          Click <Ui>New version</Ui>, or just drop your files on <em>Design files</em>: they go to the latest version, and the first
          drop makes V1. If a file with the same name is already there, choose <Ui>Replace</Ui> or{" "}
          <Ui>Keep both</Ui>. <Ui>New folder</Ui> adds a
          folder inside a version, for example for fonts. <Ui>Delete</Ui> removes a file, or a folder and everything in it,
          unless its version is approved or in review. Ask MARGEN if you need it back.
        </li>
        <li>
          Click <Ui>Send for review</Ui> once your files are in the latest version. The task goes to the person who gave it to you,
          with your message and the files. That version is closed until they decide. You still see the task, and can add notes, or{" "}
          <Ui>Withdraw</Ui> it until they&apos;ve decided.
        </li>
        <li>
          You get an email with the answer. If it&apos;s approved, the task is done. If changes are needed, the task comes back to
          you with what to change. Add your new files: choose <Ui>Update V1</Ui> (or whichever is the latest) for small changes, which
          replaces the files with the same name, or <Ui>New version</Ui> for bigger ones. Then send it for review again.
        </li>
      </ol>
      <p>
        If the task says <em>Needs a folder</em>, the person who gave it to you, or an admin, still has to choose it. Tasks without the{" "}
        <em>Design</em> label have no files or review: mark those done yourself.
      </p>
    </>
  );
}
