import { Link } from "react-router";
import { Ui } from "./GuideUi";

// The admin guide on tasks and availability.

export function AdminTasksSection() {
  return (
    <>
      <p>
        <Link to="/tasks">Tasks</Link> are to-dos for one person: you, another admin, or a factory, Marketing, Designer, Athlete or Dealer user
        (someone with one of those accounts; a factory contact without an account can't get tasks). Click <Ui>Add task</Ui> (or <Ui>Create a task</Ui> on the Dashboard), give the task a title, choose who
        it's for, and if you like a due date, its project, the order it's about and a description. The description can hold
        pictures (<Ui>Picture</Ui>, or paste or drop them in, when adding the task or later with <Ui>Edit</Ui>; take one out and
        save, and it's deleted for good); the person it's for sees them, and the
        email says a picture is there. On the task's page, admins can also drop pictures and files straight onto <em>Description</em>, or
        click <Ui>Add files</Ui>: PDF, Excel, CSV, Word and text files are listed under the text, up to 10 MB each, for everyone who sees the task. The person you give it to gets an email, unless it's you. You get an email when someone else marks a task you gave done, or adds a note to it; turn
        these off on the Email settings page if you'd rather not. A task's <em>History</em> shows every change, such as its status, due date or who it's for, with when and who made it. Only admins see which order a task is about, there and in the emails about it; a factory also sees its own orders.
      </p>
      <p>
        To add one like it, click <Ui>Clone</Ui> on a task&apos;s page. A new task opens with the same title, person, project, order, labels, description,
        pictures and files, and its due date if that&apos;s still to come. Change what you like, then click <Ui>Add task</Ui>. It starts <em>To do</em>, without the original&apos;s
        notes, history or design folder, and the original doesn&apos;t change.
      </p>
      <ul>
        <li>
          <Ui>Tasks</Ui> opens on <em>My tasks</em>: first the designs waiting for your review, then your other tasks by when they're due: Overdue, Today,
          Next 7 days, Later and No due date. Under <em>Group by</em>, <Ui>Project</Ui> sorts them by project instead. The line under the title sums up what needs you. Click the round tick to mark one done; done tasks fold away under <em>Completed</em>.
        </li>
        <li>
          To see everyone's, click the <Ui>All tasks</Ui> tab: one table with when each is due and was created, filters by status, project,
          label and owner (who has the task), sorting and tick boxes to delete. To see one person's, choose them under <em>All owners</em>. It starts with the tasks
          not done yet; choose another status in the filter. <Ui>Given by me</Ui> lists the ones you gave to others, by person.
        </li>
        <li>
          A task's page starts with its steps: <em>To do</em>, <em>In progress</em> and <em>Done</em>, or for a design, from its Designer to the
          order it's sent to, with what it's waiting for. Its notes are where you and the person it's for write updates: paste or drop up to 5 pictures in the box, or click <Ui>Add pictures</Ui>, and they show with the note. Change its status
          at the top, or click <Ui>Edit</Ui> on <em>Details</em> or <em>Description</em> to change anything else.
        </li>
      </ul>
      <p>
        A factory, Marketing or Designer user sees only the tasks given to them. They can change the status and add notes, but not change or delete
        the task, unless they manage its project.
      </p>
      <h3>Design tasks</h3>
      <p>
        A task with the <em>Design</em> label keeps its files in OneDrive, in a folder for each version (V1, V2…), and is done only once a
        version is approved.
      </p>
      <ul>
        <li>
          <strong>Approve folders first.</strong> On <Ui>Users</Ui>, click <Ui>Design folders</Ui> on a Designer&apos;s row and choose the
          OneDrive folders they may use. They see everything inside, so avoid folders with prices. This doesn&apos;t share the folder in
          OneDrive itself, and removing it here doesn&apos;t unshare it.
        </li>
        <li>
          <strong>Give the task its folder.</strong> Giving a task to a Designer adds the Design label by itself,
          and keeps it while they have the task. The label asks for a folder: an approved folder, one inside it, or a new one for
          this task. For a folder inside a folder, put / between their names, e.g. <em>LANAKILA/2027_1_LANAKILA</em>. A design task without one says <em>Needs a folder</em>, and can&apos;t be sent for review.
        </li>
        <li>
          <strong>Review.</strong> When the Designer sends a version, the task comes to whoever created it (for an automation account, the person
          it works for), with an email. It's first on your <Ui>Tasks</Ui>, and <Ui>Approve</Ui> is at the top of its page. Approving marks it done; <Ui>Ask for changes</Ui> sends it back with your note and any
          screenshots you drop or paste in, such as the client&apos;s. <Ui>Edit</Ui> under your comment changes its words or removes its screenshots later, without a new email. The Designer then updates the same version for small changes, or starts a new
          one. Any admin can
          decide; automation accounts can&apos;t.
        </li>
        <li>
          <strong>Send it to its order.</strong> The window that approves a design also asks which order it&apos;s for. Choose one and{" "}
          <Ui>Approve and send</Ui> copies the files to its <em>MARGEN Files</em>, where its factory and club can see them, and
          puts the task on the order. Choose <Ui>It isn&apos;t for an order</Ui> if it isn&apos;t for one, or <Ui>Decide later</Ui> and use{" "}
          <Ui>Send to an order</Ui> on the task when you know. The order needs its OneDrive folder first. Only admins can do this, so designs Marketing
          approves wait for you.
        </li>
        <li>
          <strong>Tidy up.</strong> <Ui>Delete</Ui> beside a file or a folder on the task removes it, a folder with everything in it. You, Marketing and the
          Designer can, but nothing in a version that&apos;s approved or in review. OneDrive&apos;s recycle bin keeps it for a while. A deleted version&apos;s number is used again, unless it was approved.
        </li>
        <li>
          <strong>No design needed after all?</strong> Click <Ui>Close without approval</Ui> and say why. An approved task can be reopened: its
          next version then needs its own review.
        </li>
      </ul>
      <h3>Projects</h3>
      <p>
        A <Link to="/projects">project</Link> gathers the tasks, notes and calls of one piece of work, with an owner, a
        description and a due date. Orders aren&apos;t put in projects. Click <Ui>Add</Ui> on <Ui>Projects</Ui>, then add tasks
        from its <em>Tasks</em> section, and calls from theirs (a call is in one project at most). You can also choose a
        call&apos;s project when you <Ui>Edit</Ui> it. Its <Ui>Status</Ui> menu marks it{" "}
        <em>In progress</em> once work starts, <em>Done</em> when it&apos;s finished, then <em>Archived</em> to take it out of the
        list. Projects shows the open ones (Active and In progress) unless you choose another status.
      </p>
      <ul>
        <li>Admins see and change every project, and only admins delete one or change its owner.</li>
        <li>
          A Marketing user can start projects, which they own. They run the projects they own, and those they&apos;re a{" "}
          <em>Delegate Admin</em> of: details, tasks, notes, history and calls. The owner and admins choose its Delegate Admins.
          Marketing users see every project and every task, and can add notes to any project, but change only the ones they
          run, and the tasks they&apos;re given.
        </li>
        <li>
          Anyone given a task in a project sees its details and their own tasks in it, nothing else.
        </li>
        <li>
          A factory user can start projects for their factory, which show its name under <em>Factory</em>. Everyone at that
          factory runs them: details, tasks, labels, notes and history. Their tasks go to the factory&apos;s users or to admins.
          Marketing users see them but don&apos;t change them, and other factories never see them.
        </li>
        <li>
          Tick <em>Admins only</em> when you add or <Ui>Edit</Ui> a project to keep it among admins: no one else (Marketing,
          Designer, Dealer, Athlete or factory users) sees it, its tasks, notes or history, and its tasks can only be given to
          admins. Its owner must be an admin and it has no Delegate Admins, so to make a shared project Admins only, first
          give it to an admin, remove its Delegate Admins and give its tasks to admins. A factory&apos;s project can&apos;t be
          Admins only.
        </li>
      </ul>
      <p>
        The top of a project&apos;s page shows how many of its tasks are done, in progress and overdue, and which is due next.
        Below are its tasks, with its notes and history beside them.
      </p>
      <p>
        Emails go to a project&apos;s owner and Delegate Admins when someone else adds a note to it, and 3 days before it&apos;s
        due; and to whoever is made its owner or Delegate Admin. Your Dashboard&apos;s <em>Your projects</em> lists the open ones you own or help manage with how much is done, then the others due soon.
      </p>
      <p>
        <em>Labels</em> are coloured tags, such as &quot;Shoot&quot;, on projects and tasks. Everyone sees them. Put them on in a
        project&apos;s or task&apos;s form, where <Ui>New label</Ui> makes one with its colour, and use the <em>All labels</em> filter
        on Projects and Tasks to see only those with a label. Click a label anywhere to open its page, which lists every
        project and task with it. <Link to="/labels">Labels</Link>, under Settings, renames,
        recolours and deletes them.
      </p>
    </>
  );
}

export function AdminAvailabilitySection() {
  return (
    <>
      <p>
        <Link to="/availability">Availability</Link> helps admins, Marketing, Designer and Dealer users find a time to meet, two of you or a group,
        by call or in person. Each of you marks when you&apos;re free this week and the two after, and the page lists the times that
        suit everyone you choose.
      </p>
      <ul>
        <li>
          Pick how you can meet under <em>Mark your free times as</em>: <Ui>Call</Ui> (blue), <Ui>In person</Ui> (green) or{" "}
          <Ui>Either</Ui> (purple). Then drag across the grid, from 7 AM to 9 PM, half an hour at a time. Dragging over free times of
          that kind clears them. It saves as you go, and times that have passed are greyed out.
        </li>
        <li>
          Under <em>Meet with</em>, add one person or several, or a whole group: <Ui>Everyone</Ui>, <Ui>All admins</Ui> or{" "}
          <Ui>All Marketing</Ui>. Each half hour shows the initials of those who are free, each on the colour of how they can meet, and an outline where everyone is.
        </li>
        <li>
          <em>Times that work</em> lists the times you&apos;re all free with a way to meet you share: a call, in person, or either.
          With three people or more, when no time suits everyone, it lists the times when all but one are free and says who
          can&apos;t make it.
        </li>
        <li>Everyone sees the grid in their own time zone, so the times line up even if you&apos;re in different countries.</li>
      </ul>
      <h3>Meetings</h3>
      <ol className="guide-steps">
        <li>
          Click <Ui>Propose</Ui> next to a time that works. Give it a title, pick when it starts and how long it lasts, choose{" "}
          <Ui>Call</Ui> or <Ui>In person</Ui>, add the call link or the place if you like, then click <Ui>Propose</Ui>.
        </li>
        <li>
          It&apos;s booked straight away, like a calendar invite. Everyone invited, and you, gets an email with the invite to add it
          to Outlook or any other calendar.
        </li>
        <li>
          Each person accepts or declines it under <em>Meetings</em> on their Availability page, and can change their answer until it
          starts. You get an email with each answer, and the meeting shows who&apos;s going.
        </li>
      </ol>
      <ul>
        <li>
          A meeting you&apos;re in holds its time on your grid (outlined while it waits for your answer) and is no longer listed
          under <em>Times that work</em>. One you&apos;ve declined doesn&apos;t.
        </li>
        <li>
          The person who proposed it can click <Ui>Cancel meeting</Ui>. Everyone invited gets an email with a cancellation that takes
          it out of their calendar.
        </li>
        <li>A meeting can&apos;t be moved. Cancel it and propose another time.</li>
        <li>Emails show the time in each person&apos;s own time zone.</li>
      </ul>
      <p>
        Admins, Marketing, Designer and Dealer users see Availability and each other&apos;s free times, and can meet with one another. Each can
        change only their own free times, and a meeting is seen only by the people in it.
      </p>
    </>
  );
}
