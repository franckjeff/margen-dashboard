import type { Audience, NotesFor } from "../../lib/roles";

// The app's releases, newest first, with what changed for each kind of user, in plain words. The What's new page
// shows them and the menu's last line shows the newest version, which must match "version" in package.json. Written by
// the release-notes skill (.claude/skills/release-notes): each note says what people can now do or will notice,
// not how it was built. A release with no notes for an audience doesn't show for them.
export type ReleaseNote = { title: string; text: string };
export type Release = {
  version: string; // major.minor.patch
  date: string; // YYYY-MM-DD, the day it went live
  summary: string; // one line, for everyone
  // Marketing's notes start with 1.3.0, Athlete users' after it and Designers' after 1.16.0, so earlier releases leave them out.
  notes: Record<Audience, ReleaseNote[]> & { marketing?: ReleaseNote[]; athlete?: ReleaseNote[]; designer?: ReleaseNote[] };
};

export const RELEASES: Release[] = [
  {
    version: "1.56.0",
    date: "2027-01-02",
    summary: "Edit your comments on designs, and emails that suit contacts who can't sign in.",
    notes: {
      admin: [
        {title: "Edit your design comments", text: "Edit, under a comment you left on a design version, changes its words or removes its screenshots. The task's notes change with it, and the version says it was edited. No new email is sent."},
        {title: "Emails without a button", text: "A factory's or club's contact who can't sign in no longer gets an Open button in emails about orders. The email asks them to reply instead, and a new order lists its items by size. Contacts who can open the order still get the button."},
        {title: "Preview both versions", text: "On Email settings, a tick box above the preview of these emails shows what someone who can't sign in gets."},
      ],
      factory: [],
      club: [],
      marketing: [
        {title: "Edit your design comments", text: "Edit, under a comment you left on a design version, changes its words or removes its screenshots. The task's notes change with it. No new email is sent."},
      ],
      athlete: [],
      designer: [
        {title: "Edited comments", text: "Whoever reviewed your design can now edit their comment. The version then says when it was edited, so check it again before you start: no new email is sent."},
      ],
    },
  },
  {
    version: "1.55.4",
    date: "2026-12-31",
    summary: "Sending a design to an order is steadier.",
    notes: {
      admin: [
        {title: "Sending designs to an order", text: "The window no longer changes for a few seconds after you click Approve and send or Send to order. It stays the same until the files are sent, then closes."},
      ],
      factory: [],
      club: [],
      marketing: [],
      athlete: [],
      designer: [],
    },
  },
  {
    version: "1.55.3",
    date: "2026-12-31",
    summary: "Styles can come in XXS.",
    notes: {
      admin: [
        {title: "Size XXS", text: "A style can now come in XXS. Tick it under Styles and price groups on the Items page: order forms and the order template then offer it. XXS is also in the list for an athlete's top size."},
        {title: "Sizes on phones", text: "The sizes under Styles and price groups now fit the screen on phones."},
      ],
      factory: [],
      club: [],
      marketing: [
        {title: "Size XXS", text: "XXS is now in the list for an athlete's top size."},
      ],
      athlete: [
        {title: "Size XXS", text: "XXS is now in the list for your top size."},
      ],
      designer: [],
    },
  },
  {
    version: "1.55.2",
    date: "2026-12-31",
    summary: "Deleting a design folder no longer shows an error.",
    notes: {
      admin: [
        {title: "Deleting design folders", text: "Deleting a folder that's open in Design files no longer shows a message that the folder isn't there any more."},
      ],
      factory: [],
      club: [],
      marketing: [
        {title: "Deleting design folders", text: "Deleting a folder that's open in Design files no longer shows a message that the folder isn't there any more."},
      ],
      athlete: [],
      designer: [
        {title: "Deleting design folders", text: "Deleting a folder that's open in Design files no longer shows a message that the folder isn't there any more."},
      ],
    },
  },
  {
    version: "1.55.1",
    date: "2026-12-31",
    summary: "Australia in every Country list, and steadier uploads.",
    notes: {
      admin: [
        {title: "Australia in Country lists", text: "You can now choose Australia in every Country list, not only for events."},
        {title: "Steadier uploads", text: "If your connection drops while you add order files, a spreadsheet of items or design files, the upload tries again by itself and carries on from where it stopped."},
      ],
      factory: [
        {title: "Steadier uploads", text: "If your connection drops while you add files to an order, the upload tries again by itself and carries on from where it stopped."},
      ],
      club: [
        {title: "Australia in Country lists", text: "You can now choose Australia in every Country list, not only for events."},
      ],
      marketing: [
        {title: "Australia in Country lists", text: "You can now choose Australia in every Country list, not only for events."},
      ],
      athlete: [
        {title: "Australia in Country lists", text: "You can now choose Australia in every Country list, not only for events."},
      ],
      designer: [
        {title: "Steadier uploads", text: "If your connection drops while you add design files, the upload tries again by itself and carries on from where it stopped."},
      ],
    },
  },
  {
    version: "1.55.0",
    date: "2026-12-31",
    summary: "A new order template, with pictures of the products.",
    notes: {
      admin: [
        {title: "New order template", text: "The order template has a new look, with sizes down the side, products across and their pictures. It's made from your current products, sizes and add-ons each time it's downloaded, on New order and in an order's Upload items window."},
        {title: "Names beside the quantity", text: "Names to print go in the cell beside the quantity, such as KAMAKA (2), WEZA (1), (1 no name). If something doesn't add up, the upload says which cell to fix. Older templates can still be uploaded."},
      ],
      factory: [],
      club: [
        {title: "New order template", text: "The template you download from the order form has a new look: pictures of each product, sizes down the side, Yes or No for add-ons, and a first sheet that explains it and adds up your order."},
        {title: "Names beside the quantity", text: "Write names to print in the cell beside the quantity, such as KAMAKA (2), WEZA (1), (1 no name). If something doesn't add up, the order form says which cell to fix. Older templates can still be uploaded."},
      ],
      marketing: [],
      athlete: [],
      designer: [],
    },
  },
  {
    version: "1.54.1",
    date: "2026-12-31",
    summary: "Search results show properly on iPhones.",
    notes: {
      admin: [
        {title: "Search on iPhone", text: "Search results now show properly on iPhones, above the keyboard, and the window has a Close button."},
      ],
      factory: [
        {title: "Search on iPhone", text: "Search results now show properly on iPhones, above the keyboard, and the window has a Close button."},
      ],
      club: [
        {title: "Search on iPhone", text: "Search results now show properly on iPhones, above the keyboard, and the window has a Close button."},
      ],
      marketing: [
        {title: "Search on iPhone", text: "Search results now show properly on iPhones, above the keyboard, and the window has a Close button."},
      ],
      athlete: [
        {title: "Search on iPhone", text: "Search results now show properly on iPhones, above the keyboard, and the window has a Close button."},
      ],
      designer: [
        {title: "Search on iPhone", text: "Search results now show properly on iPhones, above the keyboard, and the window has a Close button."},
      ],
    },
  },
  {
    version: "1.54.0",
    date: "2026-12-31",
    summary: "Pictures in a task's notes, and a bigger box to write notes in.",
    notes: {
      admin: [
        {title: "Pictures in task notes", text: "Paste, drop or choose up to 5 pictures in a task's Notes box and they're saved with your note. Click one to see it full size."},
        {title: "Bigger note box", text: "The Notes box is taller on every page, and grows as you type, so you can see more of what you're writing."},
      ],
      factory: [
        {title: "Pictures in task notes", text: "Paste, drop or choose up to 5 pictures in a task's Notes box and they're saved with your note. Click one to see it full size."},
        {title: "Bigger note box", text: "The Notes box is taller on every page, and grows as you type, so you can see more of what you're writing."},
      ],
      club: [
        {title: "Bigger note box", text: "The Notes box is taller on every page, and grows as you type, so you can see more of what you're writing."},
      ],
      marketing: [
        {title: "Pictures in task notes", text: "Paste, drop or choose up to 5 pictures in a task's Notes box and they're saved with your note. Click one to see it full size."},
        {title: "Bigger note box", text: "The Notes box is taller on every page, and grows as you type, so you can see more of what you're writing."},
      ],
      athlete: [
        {title: "Pictures in task notes", text: "Paste, drop or choose up to 5 pictures in a task's Notes box and they're saved with your note. Click one to see it full size."},
        {title: "Bigger note box", text: "The Notes box is taller on every page, and grows as you type, so you can see more of what you're writing."},
      ],
      designer: [
        {title: "Pictures in task notes", text: "Paste, drop or choose up to 5 pictures in a task's Notes box and they're saved with your note. Click one to see it full size."},
        {title: "Bigger note box", text: "The Notes box is taller on every page, and grows as you type, so you can see more of what you're writing."},
      ],
    },
  },
  {
    version: "1.53.0",
    date: "2026-12-31",
    summary: "Marketing users who race too get their athlete page with the same sign-in.",
    notes: {
      admin: [
        {title: "Marketing users who race too", text: "On Users, choose an athlete under Linked to on a Marketing user's row. They keep one sign-in and everything Marketing sees, and also get My athlete page and I'm going on events."},
      ],
      factory: [],
      club: [],
      marketing: [
        {title: "If you're an athlete too", text: "Once MARGEN links your account to your athlete page, you'll find it in the menu as My athlete page, and you can say I'm going on events. Everything else stays as it is."},
      ],
      athlete: [],
      designer: [],
    },
  },
  {
    version: "1.52.0",
    date: "2026-12-31",
    summary: "Clone a task to add another one like it.",
    notes: {
      admin: [
        {title: "Clone a task", text: "Click Clone on a task's page to add a new one with the same details, pictures and files, and change what you like before saving. It starts To do, without the original's notes, history or design folder."},
      ],
      factory: [],
      club: [],
      marketing: [
        {title: "Clone a task", text: "Click Clone on a task's page to add a new one with the same details, and change what you like before saving. Its pictures and files stay on the original."},
      ],
      athlete: [],
      designer: [
        {title: "Clone a task", text: "Click Clone on a task's page to add a new one with the same details, and change what you like before saving. Its pictures and files stay on the original."},
      ],
    },
  },
  {
    version: "1.51.0",
    date: "2026-12-31",
    summary: "A new Dashboard that starts with what needs you.",
    notes: {
      admin: [
        {title: "A new Dashboard: Needs you", text: "Everything waiting for you is in one list: notes you're tagged in, orders, order requests, new leads, social posts, designs to review, and your late and next tasks. Orders say Artwork to approve only once the factory has added its artwork."},
        {title: "Coming up and Your projects", text: "Your meetings and the next races are together in date order, and each of your projects shows how much is done. Notes and your Scrapbook are still there."},
        {title: "Orders by status and Counts are gone", text: "The number of orders at each step is in the Orders menu. App errors are now a small link at the bottom of the Dashboard."},
        {title: "Arrange it your way", text: "Customize now moves each section up, down or between the two columns. Everyone starts from the new layout, so if you had rearranged yours, please do it again."},
      ],
      factory: [
        {title: "A new Dashboard: Needs you", text: "It lists the orders where it's your turn, such as a job sheet or artwork to add, production to start or a shipping date to give, then your tasks. Your orders by status and the latest notes are beside it."},
        {title: "Arrange it your way", text: "Customize now moves each section up, down or between the two columns. Everyone starts from the new layout, so if you had rearranged yours, please do it again."},
      ],
      club: [
        {title: "A new Dashboard", text: "Your current orders come first, with how far each one is, and Submit an order is at the top. If MARGEN asks about something you reported, it shows under Needs you."},
        {title: "Arrange it your way", text: "Customize now moves each section up, down or between the two columns. Everyone starts from the new layout, so if you had rearranged yours, please do it again."},
      ],
      marketing: [
        {title: "A new Dashboard: Needs you", text: "Everything waiting for you is in one list: notes you're tagged in, social posts to change, designs to review, and your late and next tasks."},
        {title: "Coming up and Your projects", text: "Your meetings and the next races are together in date order, and each of your projects shows how much is done."},
        {title: "Arrange it your way", text: "Customize now moves each section up, down or between the two columns. Everyone starts from the new layout, so if you had rearranged yours, please do it again."},
      ],
      athlete: [
        {title: "A new Dashboard", text: "Your tasks come first under Needs you, and Coming up shows the next races and the ones you're going to."},
        {title: "Arrange it your way", text: "Customize now moves each section up, down or between the two columns. Everyone starts from the new layout, so if you had rearranged yours, please do it again."},
      ],
      designer: [
        {title: "A new Dashboard: Needs you", text: "Everything waiting for you is in one list: notes you're tagged in, designs sent back for changes, and your late and next tasks. Your meetings are under Coming up."},
        {title: "Arrange it your way", text: "Customize now moves each section up, down or between the two columns. Everyone starts from the new layout, so if you had rearranged yours, please do it again."},
      ],
    },
  },
  {
    version: "1.50.0",
    date: "2026-12-31",
    summary: "A new look for My organization and My factory, starting with the current orders.",
    notes: {
      admin: [
        {title: "New My organization and My factory pages", text: "Clubs and factories now see their current orders first, with how far each one is. Clubs still see only Received, In production and Shipped, and nothing about the factory."},
      ],
      factory: [
        {title: "A new My factory page", text: "It starts with the orders you're working on and how far each one is, in amber when it's your turn. Your address, description and contacts are below."},
      ],
      club: [
        {title: "A new My organization page", text: "It starts with your current orders and how far each one is. Your address, where orders ship and your contacts are below, and Submit an order is at the top."},
      ],
      marketing: [],
      athlete: [],
      designer: [],
    },
  },
  {
    version: "1.49.0",
    date: "2026-12-30",
    summary: "The new look on the remaining pages, the Events list and every other list.",
    notes: {
      admin: [
        {title: "A new order request page", text: "It starts with whether the request is turned into an order yet, and when it's needed by. Reject is now a button at the top."},
        {title: "A new lead page", text: "The top shows the lead's steps, from New to Converted, with their message beside their contact details."},
        {title: "A new call page", text: "The summary comes first, with the people beside it. A long transcript starts folded: click Show the whole transcript to open it."},
        {title: "A new contact page", text: "Details and address come first, then who they're with beside their notes and calls."},
        {title: "A new page for bugs and suggestions", text: "It starts with whose turn it is: with MARGEN, or waiting for an answer. History reads as plain sentences."},
        {title: "A clearer Events list", text: "The line under the title says which event is next and how many coming up have nobody going: click it to see them. List and Calendar are now tabs."},
        {title: "A new look for every list", text: "Clearer titles, blue names and more room between rows, with the filters on a line of their own. Leads, order requests, calls, projects and bugs also say under the title what's open or next."},
      ],
      factory: [
        {title: "A new look for every list", text: "Clearer titles, blue names and more room between rows, with the filters on a line of their own."},
        {title: "A new page for bugs and suggestions", text: "It starts with whose turn it is: with MARGEN, or waiting for your answer. The closing note says what was fixed or done."},
      ],
      club: [
        {title: "A new look for every list", text: "Clearer titles, blue names and more room between rows, with the filters on a line of their own."},
        {title: "A new page for bugs and suggestions", text: "It starts with whose turn it is: with MARGEN, or waiting for your answer. The closing note says what was fixed or done."},
      ],
      marketing: [
        {title: "A clearer Events list", text: "The line under the title says which event is next and how many coming up have nobody going: click it to see them. List and Calendar are now tabs."},
        {title: "A new call page", text: "The summary comes first, with the people beside it. A long transcript starts folded: click Show the whole transcript to open it."},
        {title: "A new look for every list", text: "Clearer titles, blue names and more room between rows, with the filters on a line of their own."},
        {title: "A new page for bugs and suggestions", text: "It starts with whose turn it is: with MARGEN, or waiting for your answer. The closing note says what was fixed or done."},
      ],
      athlete: [
        {title: "A clearer Events list", text: "The line under the title says which event is next: yours, if you're going to one. List and Calendar are now tabs."},
        {title: "A new page for bugs and suggestions", text: "It starts with whose turn it is: with MARGEN, or waiting for your answer. The closing note says what was fixed or done."},
      ],
      designer: [
        {title: "A new look for every list", text: "Clearer titles, blue names and more room between rows, with the filters on a line of their own."},
        {title: "A new page for bugs and suggestions", text: "It starts with whose turn it is: with MARGEN, or waiting for your answer. The closing note says what was fixed or done."},
      ],
    },
  },
  {
    version: "1.48.0",
    date: "2026-12-30",
    summary: "A new look for organizations, factories, projects, posts and events.",
    notes: {
      admin: [
        {title: "A new organization page", text: "The top shows its current orders, how far each one is and what it waits for, in amber when it needs MARGEN's approval. Shipped, cancelled and archived orders are under Past orders."},
        {title: "A new factory page", text: "The top counts its orders by status: click a number to open that list. Below, each current order shows how far it is and what it waits for."},
        {title: "A new project page", text: "The top shows how many tasks are done, in progress and overdue, and which is due next. Tasks sit beside the notes and History, which now reads as plain sentences."},
        {title: "A new Social calendar post page", text: "It starts with the post's steps, from draft to posted, and who it waits for. The pictures sit beside the caption, and History reads as plain sentences."},
        {title: "A new event page", text: "When it is, how long it lasts and where come first, with the days left until it, then the athletes going."},
      ],
      factory: [
        {title: "A new project page", text: "The top shows how many tasks are done and in progress, and which is due next."},
      ],
      club: [],
      marketing: [
        {title: "A new project page", text: "The top shows how many tasks are done, in progress and overdue, and which is due next. Tasks sit beside the notes and History, which now reads as plain sentences."},
        {title: "A new Social calendar post page", text: "It starts with the post's steps, from draft to posted, and who it waits for. The pictures sit beside the caption, and History reads as plain sentences."},
        {title: "A new event page", text: "When it is, how long it lasts and where come first, with the days left until it, then the athletes going."},
      ],
      athlete: [
        {title: "A new event page", text: "When it is, how long it lasts and where come first, with the days left until it, then who's going."},
      ],
      designer: [
        {title: "A new project page", text: "The top shows how many tasks are done and in progress, and which is due next."},
      ],
    },
  },
  {
    version: "1.47.0",
    date: "2026-12-30",
    summary: "A new look for athletes' pages.",
    notes: {
      admin: [
        {title: "A new athlete page", text: "The photo and name come first, then the year's events on a line by month, with the next one highlighted and the days left until it. Kit, contact, and clubs and sponsors follow in one card, with the name on the jersey in large."},
        {title: "Events in an athlete's History", text: "History now says when an event is added, removed or deleted, and who did it, starting from today. It also reads as plain sentences, with the latest six first."},
        {title: "Shorter events list", text: "An athlete's Events show the next eight, and Show all shows the rest. Add an event opens the box to choose one."},
      ],
      factory: [],
      club: [],
      marketing: [
        {title: "A new athlete page", text: "The photo and name come first, then the year's events on a line by month, with the next one highlighted and the days left until it. Kit, contact, and clubs and sponsors follow in one card, with the name on the jersey in large."},
        {title: "Events in an athlete's History", text: "History now says when an event is added, removed or deleted, and who did it, starting from today. It also reads as plain sentences, with the latest six first."},
        {title: "Shorter events list", text: "An athlete's Events show the next eight, and Show all shows the rest. Add an event opens the box to choose one."},
      ],
      athlete: [
        {title: "A new look for My athlete page", text: "Your photo and name come first, then your events for the year on a line by month, with the days left until the next one. Your kit, contact details, and clubs and sponsors follow in one card."},
        {title: "Shorter events list", text: "Events show your next eight, and Show all shows the rest. Add an event opens the box to choose one."},
      ],
    },
  },
  {
    version: "1.46.0",
    date: "2026-12-30",
    summary: "A new look for Tasks and each task's page.",
    notes: {
      admin: [
        {title: "A clearer Tasks page", text: "Tasks now has tabs for My tasks, All tasks and Given by me. A line at the top sums up what's overdue, waiting for your review and due soon, and each late task says how many days late it is."},
        {title: "Designs waiting for you", text: "Designs sent to you for review come first on My tasks, in a group of their own."},
        {title: "A new task page", text: "It starts with the task's steps. A design's steps go from its Designer to the order it's sent to, and Approve and Ask for changes are at the top, so there's no need to scroll."},
        {title: "Earlier reviews side by side", text: "In Design files, what you asked for on earlier versions sits beside the current one, to check it was done."},
        {title: "History in plain sentences", text: "A task's History now reads like \"Candace started it\", with the latest six first."},
      ],
      factory: [
        {title: "A clearer Tasks page", text: "Tasks now has tabs for My tasks and All tasks. A line at the top sums up what's overdue and due soon, and each late task says how many days late it is."},
        {title: "A new task page", text: "It starts with the task's steps, then its due date, details and description. Its History reads as plain sentences."},
      ],
      club: [],
      marketing: [
        {title: "A clearer Tasks page", text: "Tasks now has tabs for My tasks, All tasks and Given by me. A line at the top sums up what's overdue and due soon, and each late task says how many days late it is."},
        {title: "Designs waiting for you", text: "Designs sent to you for review come first on My tasks, and Approve and Ask for changes are at the top of the task's page."},
        {title: "A new task page", text: "It starts with the task's steps, then its due date, details and description. Its History reads as plain sentences."},
      ],
      athlete: [
        {title: "A clearer Tasks page", text: "Tasks now has tabs for My tasks and All tasks. A line at the top sums up what's overdue and due soon, and each late task says how many days late it is."},
        {title: "A new task page", text: "It starts with the task's steps, then its due date, details and description. Its History reads as plain sentences."},
      ],
      designer: [
        {title: "A clearer Tasks page", text: "Tasks now has tabs for My tasks, All tasks and Given by me. A line at the top sums up what's overdue and due soon, and each late task says how many days late it is."},
        {title: "A new task page", text: "It starts with the task's steps, then its due date, details and description. Its History reads as plain sentences."},
        {title: "What was asked before", text: "In Design files, the changes asked for on earlier versions sit beside the current one. The steps at the top show whether your design is in review, needs changes or is approved."},
      ],
    },
  },
  {
    version: "1.45.0",
    date: "2026-12-30",
    summary: "A new look for the order page.",
    notes: {
      admin: [
        {title: "A new order page", text: "A line at the top shows each step of the order, who approved what and when, and what it's waiting for. When it's needed, its details and its delivery are together under the line."},
        {title: "Clearer files", text: "MARGEN Files and Factory Files are side by side. Each file says who added it and when, with tags such as Approved job sheet and Artwork to approve. Drop files in the box, or choose them."},
        {title: "Shipping details once shipped", text: "The actual shipping date, shipping method and tracker only appear once an order ships: Mark shipped asks for them."},
        {title: "Easier history", text: "An order's history reads as sentences, latest first. Click Show all for the rest."},
      ],
      factory: [
        {title: "A new order page", text: "A line at the top shows where the order is and what it's waiting for, with when it's needed and where to deliver it underneath."},
        {title: "Clearer files", text: "Drop files in the Factory Files box, or choose them. Approved files are tagged."},
        {title: "Fewer shipping fields", text: "Until the order ships, only the estimated shipping date is asked for. Mark shipped asks for the shipping date, the shipping method and the tracker."},
      ],
      club: [{title: "A new order page", text: "A line at the top shows where your order is: Received, In production or Shipped. When you need it, its details and its delivery are together under the line."}],
      marketing: [],
      athlete: [],
      designer: [],
    },
  },
  {
    version: "1.44.4",
    date: "2026-12-30",
    summary: "Safer artwork approvals.",
    notes: {
      admin: [{title: "Tick the artwork you approve", text: "When you approve an order's artwork, no file is ticked for you any more: tick each one to use. Copies of the approved job sheet or PI are no longer listed as artwork."}],
      factory: [],
      club: [],
      marketing: [],
      athlete: [],
      designer: [],
    },
  },
  {
    version: "1.44.3",
    date: "2026-12-30",
    summary: "One folder for the factory's files, and files put straight in OneDrive can be approved.",
    notes: {
      admin: [{title: "Approve files put in OneDrive", text: "A job sheet, PI or artwork put straight in an order's Factory Files folder in OneDrive can now be approved. Open the order, and its button changes from Add to Approve: no need to add the file again."}, {title: "One Factory Files folder", text: "An order's job sheet or PI, its artwork and anything else from the factory are now together in Factory Files, without separate folders. When you approve the artwork, choose only the artwork files."}],
      factory: [{title: "One Factory Files section", text: "On an order, your job sheet or PI, your artwork and your other files are now together under Factory Files."}],
      club: [],
      marketing: [],
      athlete: [],
      designer: [],
    },
  },
  {
    version: "1.44.2",
    date: "2026-12-30",
    summary: "Approve a design and send it to its order in one window.",
    notes: {
      admin: [{title: "Approve and send in one step", text: "Approving a design now also asks which order it's for, in the same window. Choose the order and click Approve and send, or choose Decide later. The page no longer flickers when you approve."}],
      factory: [],
      club: [],
      marketing: [{title: "Smoother design approvals", text: "The page no longer flickers when you approve a design or ask for changes."}],
      athlete: [],
      designer: [],
    },
  },
  {
    version: "1.44.1",
    date: "2026-12-30",
    summary: "One place for MARGEN's files on an order.",
    notes: {
      admin: [{title: "One MARGEN Files section", text: "An order's files from MARGEN are now all in MARGEN Files, and approved designs go straight there. The order's factory and club can see it, so keep prices, quotes and invoices out, or in a folder named MARGEN only inside it, which only admins see. Upload items keeps its spreadsheet in that folder."}],
      factory: [{title: "MARGEN Files", text: "On an order, the designs from MARGEN are now under MARGEN Files."}],
      club: [{title: "MARGEN Files", text: "On your order, the designs from MARGEN are now under MARGEN Files."}],
      marketing: [],
      athlete: [],
      designer: [],
    },
  },
  {
    version: "1.44.0",
    date: "2026-12-30",
    summary: "Drop files onto a task's description, and update a design without starting a new version.",
    notes: {
      admin: [{title: "Drop files onto a task", text: "On a task's page, drop pictures and files straight onto its description, or click Add files. PDF, Excel, CSV, Word and text files are listed under the text for everyone who sees the task. You can also drop them in when adding or editing a task."}, {title: "Small changes stay in V1", text: "After you ask for changes, the Designer can now update the same version and send it for review again, instead of always starting V2."}, {title: "Version numbers come back", text: "When a design's version folder is deleted, in the Dashboard or in OneDrive, its number is used again. An approved version keeps its number."}],
      factory: [],
      club: [],
      marketing: [{title: "Files on tasks", text: "A task can now have files under its description, such as a PDF or a spreadsheet. Click one to download it."}, {title: "Small changes stay in V1", text: "After you ask for changes to a design, the Designer can now update the same version and send it for review again, instead of always starting V2."}],
      athlete: [],
      designer: [{title: "Update the same version", text: "When MARGEN asks for changes, add your new files and choose Update V1 for a small change, or New version to start V2. Then send it for review again."}, {title: "Replace a file", text: "When you add a file with a name that's already there, the app now asks whether to replace it or keep both."}, {title: "Version numbers come back", text: "If you delete a version, its number is used again, unless it was approved."}, {title: "Files on tasks", text: "A task can now have files under its description, such as a PDF or a spreadsheet. Click one to download it."}],
    },
  },
  {
    version: "1.43.1",
    date: "2026-12-30",
    summary: "A factory contact's email is optional for now.",
    notes: {
      admin: [{title: "Factory contacts without an email", text: "You can now add a factory, or a person there, without an email, and add it later. Until then the factory gets no emails from the Dashboard, and that person can't sign in."}],
      factory: [{title: "Contacts without an email", text: "On My factory, a contact's email is now optional. The person who gets MARGEN's emails still needs one."}],
      club: [],
      marketing: [],
      athlete: [],
      designer: [],
    },
  },
  {
    version: "1.43.0",
    date: "2026-12-30",
    summary: "Add screenshots when you ask for changes to a design.",
    notes: {
      admin: [{title: "Screenshots with Ask for changes", text: "When you ask for changes to a design, you can now drop, paste or choose up to 5 screenshots, such as one from the client. The Designer sees them on the task, under your note."}],
      factory: [],
      club: [],
      marketing: [{title: "Screenshots with Ask for changes", text: "When you ask for changes to a design, you can now drop, paste or choose up to 5 screenshots, such as one from the client. The Designer sees them on the task, under your note."}],
      athlete: [],
      designer: [{title: "See what to change", text: "When MARGEN asks for changes to your design, any screenshots they add now show on the task under their note. Click one to see it full size."}],
    },
  },
  {
    version: "1.42.1",
    date: "2026-12-30",
    summary: "Windows no longer close by themselves while you're filling them in.",
    notes: {
      admin: [{title: "Windows stay open", text: "A window you're typing in no longer closes when you use its scroll bar, cancel choosing a file or click beside it. To close it without saving, use ×, Cancel or Esc."}],
      factory: [{title: "Windows stay open", text: "A window you're typing in no longer closes when you use its scroll bar, cancel choosing a file or click beside it. To close it without saving, use ×, Cancel or Esc."}],
      club: [{title: "Windows stay open", text: "A window you're typing in no longer closes when you use its scroll bar, cancel choosing a file or click beside it. To close it without saving, use ×, Cancel or Esc."}],
      marketing: [{title: "Windows stay open", text: "A window you're typing in no longer closes when you use its scroll bar, cancel choosing a file or click beside it. To close it without saving, use ×, Cancel or Esc."}],
      athlete: [{title: "Windows stay open", text: "A window you're typing in no longer closes when you use its scroll bar, cancel choosing a file or click beside it. To close it without saving, use ×, Cancel or Esc."}],
      designer: [{title: "Windows stay open", text: "A window you're typing in no longer closes when you use its scroll bar, cancel choosing a file or click beside it. To close it without saving, use ×, Cancel or Esc."}],
    },
  },
  {
    version: "1.42.0",
    date: "2026-12-30",
    summary: "Designers' tasks get the Design label by themselves, and the search finds calls.",
    notes: {
      admin: [{title: "Design label added for you", text: "A task you give to a Designer now gets the Design label by itself and asks for its OneDrive folder. It keeps the label while the Designer has it, so it always goes through design review."}, {title: "Find calls in the search", text: "The search at the top of every page now finds calls by their title or topic, and shows when each one is."}],
      factory: [],
      club: [],
      marketing: [{title: "Design label added for you", text: "A task you give to a Designer now gets the Design label by itself and asks for its OneDrive folder. It keeps the label while the Designer has it, so it always goes through design review."}, {title: "Find calls in the search", text: "The search at the top of every page now finds calls by their title or topic, and shows when each one is."}],
      athlete: [],
      designer: [{title: "Your tasks are design tasks", text: "Every task given to you, or that you create for yourself, now has the Design label, with its design files and review."}],
    },
  },
  {
    version: "1.41.1",
    date: "2026-12-30",
    summary: "Order folders in OneDrive: event folders work, and clients' folders are easier to pick.",
    notes: {
      admin: [{title: "Orders in event folders", text: "An order's folder can now be in ORDERS_EVENT as well as CLIENTS. One that's already there, named with the order ID, is linked by itself when you open the order."}, {title: "Always in the client's folder", text: "A country alone, such as USA, is no longer accepted as an order's folder. When no folder has the organization's exact name, those with a close name are offered as buttons."}, {title: "Where the folder really is", text: "If an order's folder was moved in OneDrive, the order now shows its new place."}],
      factory: [],
      club: [],
      marketing: [],
      athlete: [],
      designer: [],
    },
  },
  {
    version: "1.41.0",
    date: "2026-12-30",
    summary: "See an order's tasks on its page.",
    notes: {
      admin: [{title: "Tasks on an order", text: "An order's page now lists the tasks about it, open ones first, with who has each one, its status and its due date. To put a task there, choose the order in the task's Edit window."}, {title: "Orders stay private on tasks", text: "Only admins now see which order a task is about in its History. Emails about a task name the order only to admins and the order's own factory."}],
      factory: [],
      club: [],
      marketing: [],
      athlete: [],
      designer: [],
    },
  },
  {
    version: "1.40.0",
    date: "2026-12-30",
    summary: "Drop job sheets on an order, short numbers for bugs and suggestions, and your own tasks first.",
    notes: {
      admin: [{title: "Drop job sheets and artwork", text: "Add job sheet, Add PI and Add artwork at the top of an order now take files you drag onto the window. Artwork files add up, and you can remove one before adding them."}, {title: "Numbers for bugs and suggestions", text: "Each report now has a number, such as #21, and a short link that's easy to share. Search the list for the number, or click Copy link on the report. Old links still work."}, {title: "Tasks opens on your own", text: "Clicking Tasks in the menu now shows your own tasks first, by when they're due. To see the others, choose All tasks at the top."}, {title: "Status on Email logs", text: "Each email's status is now right after its date, so it always shows. Before, long texts pushed it off the side of the page."}],
      factory: [{title: "Drop your files on the window", text: "Add job sheet, Add PI and Add artwork now take files you drag onto the window. Artwork files add up, and you can remove one before adding them."}, {title: "Tasks opens on your own", text: "Clicking Tasks in the menu now shows your own tasks first, by when they're due. To see the others, choose All tasks at the top."}, {title: "Short numbers for your reports", text: "Each bug or suggestion you send now has a number, such as #21, and a short link. Copy link on its page copies it. Old links still work."}],
      club: [{title: "Short numbers for your reports", text: "Each bug or suggestion you send now has a number, such as #21, and a short link. Copy link on its page copies it. Old links still work."}],
      marketing: [{title: "Tasks opens on your own", text: "Clicking Tasks in the menu now shows your own tasks first, by when they're due. To see the others, choose All tasks at the top."}, {title: "Short numbers for your reports", text: "Each bug or suggestion you send now has a number, such as #21, and a short link. Copy link on its page copies it. Old links still work."}],
      athlete: [{title: "Short numbers for your reports", text: "Each bug or suggestion you send now has a number, such as #21, and a short link. Copy link on its page copies it. Old links still work."}],
      designer: [{title: "Tasks opens on your own", text: "Clicking Tasks in the menu now shows your own tasks first, by when they're due. To see the others, choose All tasks at the top."}, {title: "Short numbers for your reports", text: "Each bug or suggestion you send now has a number, such as #21, and a short link. Copy link on its page copies it. Old links still work."}],
    },
  },
  {
    version: "1.39.0",
    date: "2026-12-30",
    summary: "Send an approved design straight to its order.",
    notes: {
      admin: [{title: "Send a design to its order", text: "When you approve a design, a window asks which order it's for. Choose one and its files are copied to the order's Artwork, where its factory and club can see them, and the task is put on the order."}, {title: "Not for an order, or not yet", text: "Click Not linked to an order when a design isn't for one, or Not now to decide later: Send to an order stays on the task. Designs Marketing approves wait there for you too."}],
      factory: [],
      club: [],
      marketing: [],
      athlete: [],
      designer: [],
    },
  },
  {
    version: "1.38.3",
    date: "2026-12-30",
    summary: "Designers and Marketing can delete a single design file.",
    notes: {
      admin: [{title: "Deleting design files", text: "Marketing and a task's Designer can now delete a single design file, not only a whole folder. Files in a version that's approved or in review are protected."}],
      factory: [],
      club: [],
      marketing: [{title: "Delete a design file", text: "On design tasks you can see, Delete beside a file removes just that file. It goes to OneDrive's recycle bin. Files in a version that's approved or in review can't be deleted."}],
      athlete: [],
      designer: [{title: "Delete a file", text: "Added the wrong file? Delete beside it removes just that file. It goes to OneDrive's recycle bin. Files in a version that's approved or in review can't be deleted."}],
    },
  },
  {
    version: "1.38.2",
    date: "2026-12-30",
    summary: "Type a folder path for a design, and see what happened after saving a task.",
    notes: {
      admin: [{title: "Folders inside folders", text: "When you make a design task's folder, type a path such as LANAKILA/2027_1_LANAKILA. The first folder is used if it's already there, and you see the full path before you save."}, {title: "Messages stay after saving a task", text: "After you save a task, the message saying it was saved, or what went wrong, now stays on its page. Before, it disappeared straight away."}],
      factory: [{title: "Messages stay after saving a task", text: "After you save a task, the message saying it was saved, or what went wrong, now stays on its page. Before, it disappeared straight away."}],
      club: [],
      marketing: [{title: "Folders inside folders", text: "When you make a design task's folder, type a path such as LANAKILA/2027_1_LANAKILA. The first folder is used if it's already there, and you see the full path before you save."}, {title: "Messages stay after saving a task", text: "After you save a task, the message saying it was saved, or what went wrong, now stays on its page. Before, it disappeared straight away."}],
      athlete: [],
      designer: [{title: "Folders inside folders", text: "When you make a design task's folder, type a path such as LANAKILA/2027_1_LANAKILA. The first folder is used if it's already there, and you see the full path before you save."}, {title: "Messages stay after saving a task", text: "After you save a task, the message saying it was saved, or what went wrong, now stays on its page. Before, it disappeared straight away."}],
    },
  },
  {
    version: "1.38.1",
    date: "2026-12-29",
    summary: "Design folders can be deleted, and a problem setting one is no longer hidden.",
    notes: {
      admin: [{title: "Delete design folders", text: "On a design task, Delete beside a folder removes it. The folder and everything in it go to OneDrive's recycle bin. A version that's approved or in review can't be deleted. Marketing and the task's Designer can do this too."}, {title: "Folder names checked first", text: "When you make a new design folder, the form now tells you straight away if OneDrive won't take its name."}, {title: "Problems stay on screen", text: "If a new task is saved but its design folder or a picture isn't, the message now says so. Before, it only said the task was added."}],
      factory: [],
      club: [],
      marketing: [{title: "Delete design folders", text: "On design tasks you can see, Delete beside a folder removes it. The folder and everything in it go to OneDrive's recycle bin. A version that's approved or in review can't be deleted."}, {title: "Folder names checked first", text: "When you make a new design folder, the form now tells you straight away if OneDrive won't take its name."}, {title: "Problems stay on screen", text: "If a new task is saved but its design folder or a picture isn't, the message now says so. Before, it only said the task was added."}],
      athlete: [],
      designer: [{title: "Delete a folder", text: "On your design tasks, Delete beside a folder removes it. The folder and everything in it go to OneDrive's recycle bin. A version that's approved or in review can't be deleted."}, {title: "Folder names checked first", text: "When you make a new design folder, the form now tells you straight away if OneDrive won't take its name."}, {title: "Problems stay on screen", text: "If a new task is saved but its design folder or a picture isn't, the message now says so. Before, it only said the task was added."}],
    },
  },
  {
    version: "1.38.0",
    date: "2026-12-29",
    summary: "Design tasks now hold their files, versions and approval.",
    notes: {
      admin: [{title: "Design files on tasks", text: "A task with the Design label now shows its OneDrive folder on its page, with a folder for each version of the design: V1, V2, V3."}, {title: "Approve a Designer's folders", text: "In Users, Design folders on a Designer's row sets which OneDrive folders they can use in the Dashboard. They see everything inside those folders, and nothing else."}, {title: "Review designs", text: "A Designer sends a version for review, and the task comes to whoever created it. Approve it, which marks the task Done, or Ask for changes, which gives it back with your note."}, {title: "Design tasks need approval", text: "A design task is only Done once a version is approved. An admin can also use Close without approval, with a reason."}, {title: "Emails for reviews", text: "There are new emails for a design sent for review, approved or needing changes. You can switch each one off in Email settings."}],
      factory: [],
      club: [],
      marketing: [{title: "Design files on tasks", text: "Tasks with the Design label that you created or manage now show the design's OneDrive files, version by version."}, {title: "Review designs", text: "When a Designer sends you a version, the task comes to you: Approve it, or Ask for changes with a note."}, {title: "A folder for each design task", text: "When you add the Design label to a new task for a Designer, choose one of their approved folders for it."}],
      athlete: [],
      designer: [{title: "Your design files, on the task", text: "Design tasks now show your OneDrive folder. Drop your files on the page and they go into the latest version."}, {title: "Versions", text: "New version makes the next folder: V1, V2, V3. If a file's name is already there, both are kept."}, {title: "Send for review", text: "When a version is ready, press Send for review. You get an email when it's approved or needs changes, and changes go in a new version."}, {title: "Done means approved", text: "A design task becomes Done when its design is approved, so you no longer mark it Done yourself."}],
    },
  },
  {
    version: "1.37.4",
    date: "2026-12-29",
    summary: "Long lists always load in full, and tasks only show buttons you can use.",
    notes: {
      admin: [{title: "Long lists load in full", text: "Tasks, Projects, Events, the Social calendar and other long lists now always show everything, however many records there are."}, {title: "Task buttons for Marketing", text: "On a task they can't change, Marketing users no longer see Mark done or the Status menu."}],
      factory: [],
      club: [],
      marketing: [{title: "Only buttons you can use", text: "A task's page now shows Mark done and the Status menu only when you can change that task. Before, using them on someone else's task gave an error."}],
      athlete: [],
      designer: [],
    },
  },
  {
    version: "1.37.3",
    date: "2026-12-27",
    summary: "Tasks show everyone's name again.",
    notes: {
      admin: [{title: "Task owners for Marketing", text: "Marketing now sees who each task is for, and can choose anyone in the Owner filter on Tasks. Before, everyone else showed as Nobody."}],
      factory: [],
      club: [],
      marketing: [{title: "See who has each task", text: "Tasks now shows the name of the person each task is for, and the Owner filter lists everyone with tasks. Before, only your own name showed."}],
      athlete: [],
      designer: [{title: "Names on tasks you give", text: "Tasks you give to someone else now show their name."}],
    },
  },
  {
    version: "1.37.2",
    date: "2026-12-27",
    summary: "The order form is clearer, one step at a time.",
    notes: {
      admin: [{title: "Clearer New order form", text: "New order now works like an order's items: choose the style first, and the item, its other choices and the style's add-ons show as you go. Clubs get the same in Submit an order."}, {title: "Items in one gender", text: "When an item comes in only one gender, such as Women, the form now says so."}],
      factory: [],
      club: [{title: "Easier to order", text: "In Submit an order, choose a style first: the item, then its size and quantity, show as you go, so you're only asked for what that item needs."}, {title: "Add-ons beside your items", text: "A style's add-ons, such as Hi-Vis, show with their prices as soon as you choose the style."}],
      marketing: [],
      athlete: [],
      designer: [],
    },
  },
  {
    version: "1.37.1",
    date: "2026-12-27",
    summary: "Adding items to an order is clearer, one step at a time.",
    notes: {
      admin: [{title: "Clearer order items", text: "When you edit an order's items, choose the style first: the item, then its gender, size and quantity, show as you go, each with its name above it. You're only asked for what that item needs."}, {title: "Add-ons with the items", text: "A style's add-ons show under the items as soon as you choose the style. They're no longer in the Edit window of Order details, which still shows the ones chosen."}],
      factory: [],
      club: [],
      marketing: [],
      athlete: [],
      designer: [],
    },
  },
  {
    version: "1.37.0",
    date: "2026-12-27",
    summary: "One simpler status for every order, with the job sheet or PI and the artwork approved before production.",
    notes: {
      admin: [{title: "One status for each order", text: "Every order now follows the same steps, whichever factory makes it: New, Sent to factory, Accepted, Artwork approved, In production and Shipped. The button at the top of the order offers the next one."}, {title: "Job sheet or PI, then artwork", text: "You approve the factory's job sheet or PI, which makes the order Accepted, then its artwork files, all together. Production can't start before both are approved, and nobody can skip them."}, {title: "Files sent by email", text: "When a factory emails its files, add them to the order yourself with Add job sheet, Add PI or Add artwork, then approve them. The order needs its OneDrive folder first."}, {title: "Complete before sending", text: "An order can only go to a factory once it has a client with a contact email, items and delivery details."}, {title: "Job sheet or PI per factory", text: "Each factory's page says whether it agrees to orders with a job sheet or a PI. Use Edit to change it."}, {title: "New orders and a flow diagram", text: "Received & ready is now called New orders. The User guide has a diagram of every step: who does it and what they add."}],
      factory: [{title: "Simpler order steps", text: "Orders now have one status, with fewer steps: Sent to factory, Accepted, Artwork approved, In production and Shipped."}, {title: "Add your job sheet or PI", text: "When you receive an order, add your job sheet or PI from the button at the top of the order, with your order ID and estimated shipping date. The order is Accepted once MARGEN approves it."}, {title: "Add your artwork", text: "Next, add all your artwork files together. You can start production once MARGEN approves them, and the order says which files were approved."}, {title: "Notes for MARGEN", text: "Printing, sewing and trimming are no longer steps. Write a note on the order when there's something MARGEN should know."}],
      club: [{title: "Simpler order status", text: "Your orders now show one of three steps: Received, In production or Shipped. You still get an email when an order ships."}],
      marketing: [],
      athlete: [],
      designer: [],
    },
  },
  {
    version: "1.36.0",
    date: "2026-12-23",
    summary: "A Social calendar to plan and approve Instagram posts.",
    notes: {
      admin: [{title: "Social calendar", text: "Plan MARGEN's Instagram posts under Marketing, by month or as a list of what's coming up. Events show on their days too. All times are Hong Kong time."}, {title: "Approve posts in Review", text: "Marketing prepares posts and you approve them, ask for changes with a note, or choose the winner between up to five options. The menu shows how many wait for you, and you get an email. An approved post that changes comes back for approval."}, {title: "See it as Instagram will", text: "A post's preview is cropped exactly as Instagram does it and says how much is cut. A carousel takes up to 20 pictures. Videos will come in a later version."}, {title: "Ready to post", text: "The app doesn't post for you: use Copy caption and Download on the day, post it on Instagram, then press Mark posted."}],
      factory: [],
      club: [],
      marketing: [{title: "Social calendar", text: "Plan MARGEN's Instagram posts under Marketing, by month or as a list of what's coming up. Events show on their days too. All times are Hong Kong time."}, {title: "Send posts for approval", text: "Prepare a post, add up to five options for the same date, then press Submit for approval. You get an email when an admin approves it or asks for changes. An approved post that changes goes back for approval."}, {title: "See it as Instagram will", text: "A post's preview is cropped exactly as Instagram does it and says how much is cut. A carousel takes up to 20 pictures. Videos will come in a later version."}, {title: "Ready to post", text: "The app doesn't post for you: use Copy caption and Download on the day, post it on Instagram, then press Mark posted."}],
      athlete: [],
      designer: [],
    },
  },
  {
    version: "1.35.1",
    date: "2026-12-23",
    summary: "AVIF files work as profile photos.",
    notes: {
      admin: [{title: "AVIF profile photos", text: "A profile photo can now also be an AVIF file, as well as a JPEG, PNG or WebP."}],
      factory: [],
      club: [],
      marketing: [{title: "AVIF profile photos", text: "A profile photo can now also be an AVIF file, as well as a JPEG, PNG or WebP."}],
      athlete: [{title: "AVIF profile photos", text: "A profile photo can now also be an AVIF file, as well as a JPEG, PNG or WebP."}],
      designer: [],
    },
  },
  {
    version: "1.35.0",
    date: "2026-12-23",
    summary: "A profile photo for each athlete.",
    notes: {
      admin: [{title: "Athlete profile photos", text: "Open an athlete's page and press Add photo. Drag and zoom to fit the photo in the square, then save. You can change or remove it at any time."}, {title: "Photos in lists", text: "The Athletes list and the athletes going to an event now show each athlete's small photo, or their initials until they have one."}, {title: "Who sees the photos", text: "Athletes add their own photo from their page. Other athletes only see the small photo of those going to an event. Clubs, dealers, factories and designers see none."}],
      factory: [],
      club: [],
      marketing: [{title: "Athlete profile photos", text: "Open an athlete's page and press Add photo. Drag and zoom to fit the photo in the square, then save. You can change or remove it at any time."}, {title: "Photos in lists", text: "The Athletes list and the athletes going to an event now show each athlete's small photo, or their initials until they have one."}, {title: "Who sees the photos", text: "Athletes add their own photo from their page. Other athletes only see the small photo of those going to an event. Clubs, dealers, factories and designers see none."}],
      athlete: [{title: "Your profile photo", text: "Add a photo at the top of My athlete page. Drag and zoom to fit it in the square, then save. You can change or remove it at any time."}, {title: "See who's going", text: "Events now show a small photo of each athlete going. Your small photo is shown to other athletes on events you're going to."}],
      designer: [],
    },
  },
  {
    version: "1.34.0",
    date: "2026-12-22",
    summary: "A calendar of 2027's events, with who's going to each.",
    notes: {
      admin: [{title: "Events calendar for 2027", text: "Events now has a List / Calendar switch. The calendar shows one month at a time, with the races athletes are going to filled in and how many are going. The filters work in both views, and you can share a month by its link."}, {title: "Who's going, from the calendar", text: "Click an event in the calendar to see its details and add or remove athletes."}, {title: "Athletes see each other's races", text: "Athletes can now see who else is going to each event, by name and home flag only, so they can meet up."}],
      factory: [],
      club: [],
      marketing: [{title: "Events calendar for 2027", text: "Events now has a List / Calendar switch. The calendar shows one month at a time, with the races athletes are going to filled in and how many are going. The filters work in both views, and you can share a month by its link."}, {title: "Who's going, from the calendar", text: "Click an event in the calendar to see its details and add or remove athletes."}, {title: "Athletes see each other's races", text: "Athletes can now see who else is going to each event, by name and home flag only, so they can meet up."}],
      athlete: [{title: "Events calendar for 2027", text: "Events now has a List / Calendar switch. The calendar shows one month at a time. Click an event to see its details and say whether you're going."}, {title: "See who's going", text: "You can now see which athletes are going to each event, and they can see which ones you're going to. Athletes only see each other's names and home flags."}, {title: "Only my events", text: "Choose Only my events in the athletes filter to see just your own races."}],
      designer: [],
    },
  },
  {
    version: "1.33.1",
    date: "2026-12-22",
    summary: "Brazil and Portugal in the Country lists.",
    notes: {
      admin: [{title: "Brazil and Portugal", text: "Country lists now include Brazil and Portugal, on every form with an address or a place."}],
      factory: [],
      club: [{title: "Brazil and Portugal", text: "You can now choose Brazil and Portugal as a country, for a delivery address or a race."}],
      marketing: [{title: "Brazil and Portugal", text: "Country lists now include Brazil and Portugal, on every form with an address or a place."}],
      athlete: [{title: "Brazil and Portugal", text: "Country lists now include Brazil and Portugal, on every form with an address or a place."}],
      designer: [],
    },
  },
  {
    version: "1.33.0",
    date: "2026-12-22",
    summary: "Events with a start date, an end date and their number of days, and bug reports that open over the page you're on.",
    notes: {
      admin: [{title: "Events lasting several days", text: "Events now have a start date and an end date, and show how many days they last. Leave the end date empty for a one-day event. An event stays under Upcoming until its last day."}, {title: "Report without losing work", text: "Bugs & suggestions in the menu now opens over the page you're on, so an order or form you're filling in stays as it was. See all reports in that window opens the full list."}],
      factory: [{title: "Report without losing work", text: "Bugs & suggestions in the menu now opens over the page you're on, so an order or form you're filling in stays as it was. See all reports in that window opens the full list."}],
      club: [{title: "Race dates", text: "The race list on the order form shows all the days a race lasts, and you can give an end date when you add a missing one."}, {title: "Report without losing work", text: "Bugs & suggestions in the menu now opens over the page you're on, so an order or form you're filling in stays as it was. See all reports in that window opens the full list."}],
      marketing: [{title: "Events lasting several days", text: "Events now have a start date and an end date, and show how many days they last. Leave the end date empty for a one-day event. An event stays under Upcoming until its last day."}, {title: "Report without losing work", text: "Bugs & suggestions in the menu now opens over the page you're on, so an order or form you're filling in stays as it was. See all reports in that window opens the full list."}],
      athlete: [{title: "Events lasting several days", text: "Events now have a start date and an end date, and show how many days they last. Leave the end date empty for a one-day event. An event stays under Upcoming until its last day."}, {title: "Report without losing work", text: "Bugs & suggestions in the menu now opens over the page you're on, so an order or form you're filling in stays as it was. See all reports in that window opens the full list."}],
      designer: [{title: "Report without losing work", text: "Bugs & suggestions in the menu now opens over the page you're on, so an order or form you're filling in stays as it was. See all reports in that window opens the full list."}],
    },
  },
  {
    version: "1.32.0",
    date: "2026-12-22",
    summary: "A tidier menu, clearer order names, Tasks by owner, better search results, athlete names on Events, a shorter Dashboard and smoother page changes.",
    notes: {
      admin: [{title: "A tidier menu", text: "Only one menu group opens at a time, long names wrap instead of being cut off, and Help and your account always stay at the bottom of the menu."}, {title: "Clearer order names", text: "The New orders page is now Received & ready, with a line saying how many are Received and how many Ready for prod, matching the Dashboard. Cancelled & archived is now Archived."}, {title: "Tasks by owner", text: "On Tasks, an All owners filter replaces the search box: pick a person to see the tasks they have. Long task titles wrap so Status and Due date always fit."}, {title: "Better search results", text: "Results in the search at the top say when each was created when it has no due date. Finished tasks, shipped or cancelled orders and done projects are greyed out and listed last."}, {title: "Who's going to events", text: "Events shows the athletes going by name, like Kai L., Ana L. +1, and its filters no longer get cut short."}, {title: "A shorter Dashboard", text: "Notes show the newest 5, with View all for the rest. App errors moved to Settings, App errors, and the Dashboard just shows how many are waiting."}],
      factory: [{title: "Clearer order names", text: "The New orders page is now Received & ready, with a line saying how many are Received and how many Ready for prod, matching the Dashboard. Cancelled & archived is now Archived."}, {title: "Tasks by owner", text: "On Tasks, an All owners filter replaces the search box: pick a person to see the tasks they have. Long task titles wrap so Status and Due date always fit."}, {title: "Better search results", text: "Results in the search at the top say when each was created when it has no due date. Finished tasks, shipped or cancelled orders and done projects are greyed out and listed last."}, {title: "A shorter Dashboard", text: "Notes on your Dashboard show the newest 5, with View all for the rest."}, {title: "Smoother page changes", text: "Pages show grey lines while they load instead of the previous page or a count of 0, and on phones filters now hide rows as they should."}],
      club: [{title: "Clearer order names", text: "The New orders page is now Received & ready, with a line saying how many are Received and how many Ready for prod, matching the Dashboard. Cancelled & archived is now Archived."}, {title: "Better search results", text: "Results in the search at the top say when each was created when it has no due date. Finished tasks, shipped or cancelled orders and done projects are greyed out and listed last."}, {title: "Smoother page changes", text: "Pages show grey lines while they load instead of the previous page or a count of 0, and on phones filters now hide rows as they should."}],
      marketing: [{title: "A tidier menu", text: "Only one menu group opens at a time, long names wrap instead of being cut off, and Help and your account always stay at the bottom of the menu."}, {title: "Tasks by owner", text: "On Tasks, an All owners filter replaces the search box: pick a person to see the tasks they have. Long task titles wrap so Status and Due date always fit."}, {title: "Better search results", text: "Results in the search at the top say when each was created when it has no due date. Finished tasks, shipped or cancelled orders and done projects are greyed out and listed last."}, {title: "Who's going to events", text: "Events shows the athletes going by name, like Kai L., Ana L. +1, and its filters no longer get cut short."}, {title: "A shorter Dashboard", text: "Notes on your Dashboard show the newest 5, with View all for the rest."}, {title: "Smoother page changes", text: "Pages show grey lines while they load instead of the previous page or a count of 0, and on phones filters now hide rows as they should."}],
      athlete: [{title: "A tidier menu", text: "Only one menu group opens at a time, long names wrap instead of being cut off, and Help and your account always stay at the bottom of the menu."}, {title: "Tasks by owner", text: "On Tasks, an All owners filter replaces the search box: pick a person to see the tasks they have. Long task titles wrap so Status and Due date always fit."}, {title: "Better search results", text: "Results in the search at the top say when each was created when it has no due date. Finished tasks, shipped or cancelled orders and done projects are greyed out and listed last."}, {title: "Smoother page changes", text: "Pages show grey lines while they load instead of the previous page or a count of 0, and on phones filters now hide rows as they should."}],
      designer: [{title: "A tidier menu", text: "Only one menu group opens at a time, long names wrap instead of being cut off, and Help and your account always stay at the bottom of the menu."}, {title: "Tasks by owner", text: "On Tasks, an All owners filter replaces the search box: pick a person to see the tasks they have. Long task titles wrap so Status and Due date always fit."}, {title: "Better search results", text: "Results in the search at the top say when each was created when it has no due date. Finished tasks, shipped or cancelled orders and done projects are greyed out and listed last."}, {title: "A shorter Dashboard", text: "Notes on your Dashboard show the newest 5, with View all for the rest."}, {title: "Smoother page changes", text: "Pages show grey lines while they load instead of the previous page or a count of 0, and on phones filters now hide rows as they should."}],
    },
  },
  {
    version: "1.31.1",
    date: "2026-12-22",
    summary: "Shareable event filters with With and Without athletes, a folded read-only Scrapbook, safer Delete on lists, and a narrower menu.",
    notes: {
      admin: [{title: "Event filters, shareable", text: "On Events, the Athletes filter now offers With athletes and Without athletes, Clear filters resets them all, and the heading shows how many of the events are shown, like 10 of 68. The filters are in the page's link, so you can share a filtered list, and they stay when you open an event and come back."}, {title: "A tidier Scrapbook", text: "Your Scrapbook now opens folded and read-only on the Dashboard: Expand shows it all, and only Edit lets you change it. Done saves; Cancel puts back what was there when you pressed Edit."}, {title: "Safer Delete on lists", text: "A ticked row that a filter or search hides is now unticked, so changing the filter never adds it back to what Delete would remove."}, {title: "A narrower menu", text: "The menu's text is a little smaller, so the menu takes less room."}],
      factory: [{title: "A narrower menu", text: "The menu's text is a little smaller, so the menu takes less room."}],
      club: [{title: "A narrower menu", text: "The menu's text is a little smaller, so the menu takes less room."}],
      marketing: [{title: "Event filters, shareable", text: "On Events, the Athletes filter now offers With athletes and Without athletes, Clear filters resets them all, and the heading shows how many of the events are shown, like 10 of 68. The filters are in the page's link, so you can share a filtered list, and they stay when you open an event and come back."}, {title: "A tidier Scrapbook", text: "Your Scrapbook now opens folded and read-only on the Dashboard: Expand shows it all, and only Edit lets you change it. Done saves; Cancel puts back what was there when you pressed Edit."}, {title: "Safer Delete on lists", text: "A ticked row that a filter or search hides is now unticked, so changing the filter never adds it back to what Delete would remove."}, {title: "A narrower menu", text: "The menu's text is a little smaller, so the menu takes less room."}],
      athlete: [{title: "Event filters, shareable", text: "On Events, Clear filters resets them all, the heading shows how many of the events are shown, and the filters are in the page's link, so you can share a filtered list."}, {title: "A narrower menu", text: "The menu's text is a little smaller, so the menu takes less room."}],
      designer: [{title: "A narrower menu", text: "The menu's text is a little smaller, so the menu takes less room."}],
    },
  },
  {
    version: "1.31.0",
    date: "2026-12-22",
    summary: "Search everything from the top of any page, filter events by country, region, month and athlete, and events say Region instead of State.",
    notes: {
      admin: [{title: "Search everything", text: "The Search… box at the top of every page, or Ctrl K (⌘K on a Mac), finds tasks by number or title, projects, orders, clubs, contacts, athletes, events, leads and factories, including words in their notes. Use the arrows and Enter to open a result, Esc to close; with nothing typed it shows what you opened recently and your open tasks."}, {title: "Event filters", text: "Events can now be filtered by country, region, month and the athlete going, and your choices stay set while you work."}, {title: "Region, not State", text: "Events, and the Athletes list, now say Region instead of State, since many are regions such as Waikato or Tahiti."}],
      factory: [{title: "Search everything", text: "The Search… box at the top of every page, or Ctrl K (⌘K on a Mac), finds what you can open by name, number or words in its notes. Use the arrows and Enter to open a result, Esc to close; with nothing typed it shows what you opened recently and your open tasks."}],
      club: [{title: "Search everything", text: "The Search… box at the top of every page, or Ctrl K (⌘K on a Mac), finds what you can open by name, number or words in its notes. Use the arrows and Enter to open a result, Esc to close; with nothing typed it shows what you opened recently and your open tasks."}, {title: "Region, not State", text: "When you add a race from the order form, its place is now called Region instead of State."}],
      marketing: [{title: "Search everything", text: "The Search… box at the top of every page, or Ctrl K (⌘K on a Mac), finds what you can open by name, number or words in its notes. Use the arrows and Enter to open a result, Esc to close; with nothing typed it shows what you opened recently and your open tasks."}, {title: "Event filters", text: "Events can now be filtered by country, region, month and the athlete going, and your choices stay set while you work."}, {title: "Region, not State", text: "Events, and the Athletes list, now say Region instead of State, since many are regions such as Waikato or Tahiti."}],
      athlete: [{title: "Search everything", text: "The Search… box at the top of every page, or Ctrl K (⌘K on a Mac), finds what you can open by name, number or words in its notes. Use the arrows and Enter to open a result, Esc to close; with nothing typed it shows what you opened recently and your open tasks."}, {title: "Event filters", text: "Events can now be filtered by country, region and month, and your choices stay set while you work."}, {title: "Region, not State", text: "Events now say Region instead of State, since many are regions such as Waikato or Tahiti."}],
      designer: [{title: "Search everything", text: "The Search… box at the top of every page, or Ctrl K (⌘K on a Mac), finds what you can open by name, number or words in its notes. Use the arrows and Enter to open a result, Esc to close; with nothing typed it shows what you opened recently and your open tasks."}],
    },
  },
  {
    version: "1.30.0",
    date: "2026-12-22",
    summary: "Tasks opens on all tasks, with project filters and creation dates, and keeps your filters when you switch views.",
    notes: {
      admin: [
        { title: "Tasks, all in one place", text: "My tasks in the menu is now Tasks. It opens on All tasks, a table with when each task is due and when it was made; My tasks and Given by me are in its Show list." },
        { title: "Filters that stay put", text: "Filter tasks by status, project or label, or search them: your choices now stay the same when you switch between All tasks, My tasks and Given by me. The Automation filter is gone: choose the Automation label instead." },
      ],
      factory: [{ title: "Tasks, all in one place", text: "My tasks in the menu is now Tasks. It opens on All tasks, a table with when each task is due and when it was made; My tasks and Given by me are in its Show list." }, { title: "Filters that stay put", text: "Filter tasks by status, project or label, or search them: your choices now stay the same when you switch views." }],
      club: [],
      marketing: [{ title: "Tasks, all in one place", text: "My tasks in the menu is now Tasks. It opens on All tasks, a table with when each task is due and when it was made; My tasks and Given by me are in its Show list." }, { title: "Filters that stay put", text: "Filter tasks by status, project or label, or search them: your choices now stay the same when you switch between All tasks, My tasks and Given by me. The Automation filter is gone: choose the Automation label instead." }],
      athlete: [{ title: "Tasks, all in one place", text: "My tasks in the menu is now Tasks. It opens on All tasks, a table with when each task is due and when it was made; My tasks and Given by me are in its Show list." }, { title: "Filters that stay put", text: "Filter tasks by status, project or label, or search them: your choices now stay the same when you switch views." }],
      designer: [{ title: "Tasks, all in one place", text: "My tasks in the menu is now Tasks. It opens on All tasks, a table with when each task is due and when it was made; My tasks and Given by me are in its Show list." }, { title: "Filters that stay put", text: "Filter tasks by status, project or label, or search them: your choices now stay the same when you switch between All tasks, My tasks and Given by me. The Automation filter is gone: choose the Automation label instead." }],
    },
  },
  {
    version: "1.29.0",
    date: "2026-12-22",
    summary: "Automation accounts can work for a person and share their Scrapbook, and the logo shows MARGEN in white.",
    notes: {
      admin: [
        { title: "Automations work for someone", text: "On Users, an Admin Automation or Marketing Automation account can work for a real person: choose them under Linked to. The two then share one Scrapbook, so what either writes, the other sees." },
        { title: "MARGEN in white", text: "The logo now shows MARGEN in white, with the rest in blue, so it reads more clearly." },
      ],
      factory: [{ title: "MARGEN in white", text: "The logo now shows MARGEN in white, with the rest in blue, so it reads more clearly." }],
      club: [{ title: "MARGEN in white", text: "The logo now shows MARGEN in white, with the rest in blue, so it reads more clearly." }],
      marketing: [{ title: "MARGEN in white", text: "The logo now shows MARGEN in white, with the rest in blue, so it reads more clearly." }],
      athlete: [{ title: "MARGEN in white", text: "The logo now shows MARGEN in white, with the rest in blue, so it reads more clearly." }],
      designer: [{ title: "MARGEN in white", text: "The logo now shows MARGEN in white, with the rest in blue, so it reads more clearly." }],
    },
  },
  {
    version: "1.28.4",
    date: "2026-12-22",
    summary: "Designer users can change the status of their tasks in a project.",
    notes: {
      admin: [
        { title: "Designers' tasks in projects", text: "A Designer user can now change the status of a task you gave them in a project; saving it was refused before." },
      ],
      factory: [],
      club: [],
      marketing: [],
      athlete: [],
      designer: [
        { title: "Tasks in a project", text: "You can now change the status of a task of yours that MARGEN put in a project, which wasn't saved before." },
      ],
    },
  },
  {
    version: "1.28.3",
    date: "2026-12-22",
    summary: "The logo is now blue, and private projects have a section of their own.",
    notes: {
      admin: [
        { title: "Private projects section", text: "On Projects, the Dashboard's My projects and a label's page, Admins only projects are listed in their own Private projects section, below the shared ones." },
        { title: "Blue logo", text: "The MARGEN Customs logo is now the app's ocean blue, so it stands out on the menu." },
      ],
      factory: [{ title: "Blue logo", text: "The MARGEN Customs logo is now the app's ocean blue, so it stands out on the menu." }],
      club: [{ title: "Blue logo", text: "The MARGEN Customs logo is now the app's ocean blue, so it stands out on the menu." }],
      marketing: [{ title: "Blue logo", text: "The MARGEN Customs logo is now the app's ocean blue, so it stands out on the menu." }],
      athlete: [{ title: "Blue logo", text: "The MARGEN Customs logo is now the app's ocean blue, so it stands out on the menu." }],
      designer: [{ title: "Blue logo", text: "The MARGEN Customs logo is now the app's ocean blue, so it stands out on the menu." }],
    },
  },
  {
    version: "1.28.2",
    date: "2026-12-22",
    summary: "A padlock marks Admins only projects on the Projects list.",
    notes: {
      admin: [
        { title: "Padlock on private projects", text: "On the Projects list, a padlock before a project's name shows it's Admins only: no one but admins can see it." },
      ],
      factory: [],
      club: [],
      marketing: [],
      athlete: [],
      designer: [],
    },
  },
  {
    version: "1.28.1",
    date: "2026-12-22",
    summary: "Automation accounts no longer get emails.",
    notes: {
      admin: [
        { title: "No emails to automations", text: "Admin Automation and Marketing Automation accounts no longer get emails, such as when a task is given to one. The Emails log lists any meant for them as not sent. Their welcome email and Forgot your password? still work." },
      ],
      factory: [],
      club: [],
      marketing: [],
      athlete: [],
      designer: [],
    },
  },
  {
    version: "1.28.0",
    date: "2026-12-22",
    summary: "One New order form for admins, races chosen from Events on the order form, and add-ons when editing an order's items.",
    notes: {
      admin: [
        { title: "One order form", text: "Add on New, Create an order on the Dashboard and on an organization all open New order: give the Margen order ID and organization, then the items, as a club would, or the order template. Create order makes the order with its items at once, and Create order without items works when you don't have them yet." },
        { title: "Races from Events", text: "On the order form, type a race's name to choose it from Events, with its date and place. Missing? Add a new event right there." },
        { title: "New events to check", text: "When a club, athlete, dealer or Marketing user adds an event, every admin gets an email to check it's right. Turn it off on the Email page under New events to check." },
        { title: "Add-ons on Order items", text: "Edit on an order's items now shows the add-ons for its styles, ticked for the whole order and saved as you tick." },
        { title: "Orders out of projects", text: "Orders are no longer put in projects. A project holds its tasks, notes and calls." },
      ],
      factory: [],
      club: [
        { title: "Choose your race", text: "On Submit an order, type your race's name to choose it from the list, with its date and place. Not there? Click Add a new event to add it: MARGEN checks it." },
      ],
      marketing: [
        { title: "Orders out of projects", text: "Orders are no longer put in projects. A project holds its tasks, notes and calls." },
      ],
      athlete: [],
      designer: [],
    },
  },
  {
    version: "1.27.0",
    date: "2026-12-21",
    summary: "Tasks given to automation accounts get the Automation label, and the Tasks lists filter Automation or Manual tasks.",
    notes: {
      admin: [
        { title: "Automation tasks", text: "A task given to an Admin Automation or Marketing Automation account gets the Automation label, which comes off again when a person is given it. Filter the Tasks lists to Automation or Manual tasks." },
      ],
      factory: [
        { title: "Automation or manual", text: "Filter your tasks to Automation tasks, given to an automation account, or Manual ones." },
      ],
      club: [],
      marketing: [
        { title: "Automation tasks", text: "A task given to an Admin Automation or Marketing Automation account gets the Automation label, which comes off again when a person is given it. Filter the Tasks lists to Automation or Manual tasks." },
      ],
      athlete: [
        { title: "Automation or manual", text: "Filter your tasks to Automation tasks, given to an automation account, or Manual ones." },
      ],
      designer: [
        { title: "Automation or manual", text: "Filter your tasks to Automation tasks, given to an automation account, or Manual ones." },
      ],
    },
  },
  {
    version: "1.26.0",
    date: "2026-12-21",
    summary: "Admin Automation and Marketing Automation accounts, and Country lists in A to Z order.",
    notes: {
      admin: [
        { title: "Automation accounts", text: "On Users, an account can now be Admin Automation or Marketing Automation: exactly the access of Admin or Marketing, named so you can tell the accounts automations sign in with apart." },
        { title: "Countries A to Z", text: "Every Country list is now in alphabetical order, and the Contacts country filter lists No country last." },
      ],
      factory: [
        { title: "Countries A to Z", text: "Every Country list is now in alphabetical order." },
      ],
      club: [
        { title: "Countries A to Z", text: "Every Country list is now in alphabetical order." },
      ],
      marketing: [
        { title: "Countries A to Z", text: "Every Country list is now in alphabetical order." },
      ],
      athlete: [
        { title: "Countries A to Z", text: "Every Country list is now in alphabetical order." },
      ],
      designer: [],
    },
  },
  {
    version: "1.25.3",
    date: "2026-12-21",
    summary: "Fijian athletes have their flag, and events can be in Australia, Fiji or New Zealand.",
    notes: {
      admin: [
        { title: "Fijian athletes", text: "Athletes from Fiji have the Fiji flag beside their name, and their own Fijians section on the Athletes list, after Tahitians." },
        { title: "Races abroad", text: "An event's Country can now be Australia, Fiji or New Zealand." },
      ],
      factory: [],
      club: [],
      marketing: [
        { title: "Fijian athletes", text: "Athletes from Fiji have the Fiji flag beside their name, and their own Fijians section on the Athletes list, after Tahitians." },
        { title: "Races abroad", text: "An event's Country can now be Australia, Fiji or New Zealand." },
      ],
      athlete: [
        { title: "Races abroad", text: "An event's Country can now be Australia, Fiji or New Zealand." },
        { title: "Fijian athletes", text: "Athletes from Fiji have the Fiji flag beside their name on a race's list of athletes going." },
      ],
      designer: [],
    },
  },
  {
    version: "1.25.2",
    date: "2026-12-21",
    summary: "Fiji is in the Country lists.",
    notes: {
      admin: [
        { title: "Fiji", text: "Fiji is now in every Country list: organizations, contacts, athletes, factories, leads, events and delivery addresses. FIJI or FJ, typed or imported, is written Fiji." },
      ],
      factory: [],
      club: [
        { title: "Fiji", text: "Fiji is now in the Country lists." },
      ],
      marketing: [
        { title: "Fiji", text: "Fiji is now in the Country lists." },
      ],
      athlete: [
        { title: "Fiji", text: "Fiji is now in the Country lists." },
      ],
      designer: [],
    },
  },
  {
    version: "1.25.1",
    date: "2026-12-21",
    summary: "Custom names only where they're printed.",
    notes: {
      admin: [
        { title: "Custom names where printed", text: "The Custom name box now shows only for styles with a name print add-on, such as Racer Jerseys: not for hats, on Submit an order or an order's items. Add a name print add-on to another style on the Prices page and its box comes back." },
        { title: "Smaller improvements", text: "Choosing another item clears the size, so a hat's One Size isn't carried over. A name for a hat on the order template's Names sheet says which row to fix." },
      ],
      factory: [],
      club: [
        { title: "Custom names where printed", text: "The Custom name box now shows only for items that can have a name printed, such as Racer Jerseys, not for hats. Hat add-ons are still chosen once for the whole order." },
      ],
      marketing: [],
      athlete: [],
      designer: [],
    },
  },
  {
    version: "1.25.0",
    date: "2026-12-18",
    summary: "Each style has its own sizes, and order forms offer only those.",
    notes: {
      admin: [
        { title: "Sizes per style", text: "On the Items page, tick the sizes each style comes in. Adding an item to an order, on Submit an order or an order's items, then offers only its style's sizes, and a One Size style such as Hats fills its size in." },
        { title: "More sizes", text: "4XL, waist sizes 30 to 36 for Boardshorts, and One Size for Hats and Beanies. The hats already ordered as XS are now One Size." },
        { title: "Order template by size", text: "Each style's sheet in the order template has only that style's sizes, and an uploaded file with a size the style doesn't come in says which line to fix." },
      ],
      factory: [
        { title: "One Size hats", text: "Hats and Beanies now read One Size, and an order's sizes are listed kids first, then adult." },
      ],
      club: [
        { title: "Sizes per style", text: "When you add an item, the Size list shows only the sizes it comes in: Racer Jerseys 2 to 14 and XS to 4XL, Boardshorts 30 to 36, and Hats and Beanies are One Size." },
        { title: "Order template by size", text: "Each style's sheet in the order template has only that style's sizes." },
      ],
      marketing: [],
      athlete: [],
      designer: [],
    },
  },
  {
    version: "1.24.1",
    date: "2026-12-18",
    summary: "Choose a style first when adding items to an order.",
    notes: {
      admin: [
        { title: "Items by style", text: "On Submit an order and when you edit an order's items, choose a style first, then pick from only that style's items. The styles are those on the Items page, in their order." },
      ],
      factory: [],
      club: [
        { title: "Items by style", text: "On Submit an order, choose a style first, such as Racer Jerseys or Hats, then pick from only that style's items." },
      ],
      marketing: [],
      athlete: [],
      designer: [],
    },
  },
  {
    version: "1.24.0",
    date: "2026-12-18",
    summary: "Admins only projects, and every task has a short number for a clean link.",
    notes: {
      admin: [
        { title: "Admins only projects", text: "Tick Admins only when you add or edit a project, and no one else sees it, its tasks, notes or history. Its tasks can only be given to admins, and only admins can be tagged in its notes. Its owner must be an admin and it has no Delegate Admins. Every project you have now stays shared as it was." },
        { title: "Task numbers", text: "Every task has a number, shown as #42 before its title, and its link is short: …/#/tasks/42. Copy link on a task's page copies it, ready to paste in a message. Search a task list by its number, too. Older links still open the task." },
      ],
      factory: [
        { title: "Task numbers", text: "Every task has a number, shown as #42 before its title, and its link is short. Copy link on a task's page copies it, ready to paste in a message. Older links still open the task." },
      ],
      club: [],
      marketing: [
        { title: "Task numbers", text: "Every task has a number, shown as #42 before its title, and its link is short: …/#/tasks/42. Copy link on a task's page copies it, ready to paste in a message. Search a task list by its number, too. Older links still open the task." },
      ],
      athlete: [
        { title: "Task numbers", text: "Every task has a number, shown as #42 before its title, and its link is short. Copy link on a task's page copies it, ready to paste in a message." },
      ],
      designer: [
        { title: "Task numbers", text: "Every task has a number, shown as #42 before its title, and its link is short. Copy link on a task's page copies it, ready to paste in a message." },
      ],
    },
  },
  {
    version: "1.23.0",
    date: "2026-12-18",
    summary: "Suggest a feature, countries and US states from lists, and the project on every task.",
    notes: {
      admin: [
        { title: "Suggest a feature", text: "Bug reports is now Bugs & suggestions: beside Report a bug, anyone can click Suggest a feature. Suggestions are followed like bug reports, with notes and emails, and you mark them done rather than fixed. The Type menu shows bugs or suggestions only." },
        { title: "Countries and states from lists", text: "Every Country box offers United States, France, China, French Polynesia and Hong Kong, and with United States chosen, State lists the US states. Names are always written in full, so HI is saved as Hawaii, including leads from the website." },
        { title: "The project on every task", text: "My tasks, Given by me, Upcoming tasks and label pages show each task's project in the same place, or No project." },
        { title: "Smaller improvements", text: "The Dashboard's Create an order and Create a task buttons have an icon, and their names are centered. The counter for open reports now reads Open bugs & suggestions." },
      ],
      factory: [
        { title: "Suggest a feature", text: "Bug reports is now Bugs & suggestions: beside Report a bug, click Suggest a feature to tell MARGEN what you'd like the app to do. You follow it like a bug report, with notes and emails." },
        { title: "Countries and states from lists", text: "The Country box on My factory offers a list, and with United States chosen, State lists the US states." },
        { title: "The project on every task", text: "Your task lists show each task's project in the same place, or No project." },
      ],
      club: [
        { title: "Suggest a feature", text: "Bug reports is now Bugs & suggestions: beside Report a bug, click Suggest a feature to tell MARGEN what you'd like the app to do. You follow it like a bug report, with notes and emails." },
        { title: "Countries and states from lists", text: "Country boxes, on My organization and an order's delivery address, offer a list, and with United States chosen, State lists the US states." },
        { title: "A clearer Dashboard button", text: "Submit an order on your Dashboard has an icon, and its name is centered." },
      ],
      marketing: [
        { title: "Suggest a feature", text: "Bug reports is now Bugs & suggestions: beside Report a bug, click Suggest a feature to tell MARGEN what you'd like the app to do. You follow it like a bug report, with notes and emails." },
        { title: "Countries and states from lists", text: "Every Country box offers a list, and with United States chosen, State lists the US states, always written in full." },
        { title: "The project on every task", text: "My tasks, Given by me, Upcoming tasks and label pages show each task's project in the same place, or No project." },
        { title: "A clearer Dashboard button", text: "Create a task on your Dashboard has an icon, and its name is centered." },
      ],
      athlete: [
        { title: "Suggest a feature", text: "Bug reports is now Bugs & suggestions: beside Report a bug, click Suggest a feature to tell MARGEN what you'd like the app to do." },
        { title: "Countries and states from lists", text: "The Country box on your athlete page offers a list, and with United States chosen, State lists the US states." },
        { title: "The project on every task", text: "Your task lists show each task's project in the same place, or No project." },
      ],
      designer: [
        { title: "Suggest a feature", text: "Bug reports is now Bugs & suggestions: beside Report a bug, click Suggest a feature to tell MARGEN what you'd like the app to do." },
        { title: "The project on every task", text: "Your task lists show each task's project in the same place, or No project." },
      ],
    },
  },
  {
    version: "1.22.0",
    date: "2026-12-18",
    summary: "A Dashboard you arrange like widgets, with more counters, and a tidier menu.",
    notes: {
      admin: [
        { title: "Dashboard widgets", text: "In Customize, Remove takes a section off your Dashboard, and Add a section brings it back. Inside Counts, drag each counter, move it with the arrows, or remove it with ×, and add it back under Add a counter." },
        { title: "More counters", text: "Counts on your Dashboard now shows open projects, organizations, athletes and users, beside your tasks still to do and open bug reports. Click one to open its page." },
        { title: "Can sign in on Athletes", text: "The Athletes list shows whether each athlete can sign in, in place of the Clubs column. Clubs are still found by the search." },
        { title: "Searching for an event", text: "On an athlete's page, type in the event box to find an event by its name, date or place; the list scrolls." },
        { title: "Smaller improvements", text: "The menu shows counts on the order pages only. All tasks lists the task before its project. The Scrapbook stays on the Dashboard for admins, Marketing and Dealers only, and Athletes no longer have Projects." },
      ],
      factory: [
        { title: "Dashboard widgets", text: "In Customize, Remove takes a section off your Dashboard, and Add a section brings it back. Counts now shows your open projects beside your tasks, and each counter can be moved or removed on its own." },
        { title: "A tidier menu", text: "The menu shows counts on the order pages only, and the Scrapbook has left your Dashboard." },
      ],
      club: [
        { title: "A tidier Dashboard", text: "The Scrapbook has left your Dashboard." },
      ],
      marketing: [
        { title: "Dashboard widgets", text: "In Customize, Remove takes a section off your Dashboard, and Add a section brings it back. Inside Counts, drag each counter, move it with the arrows, or remove it with ×." },
        { title: "More counters", text: "Counts now shows open projects and athletes beside your tasks still to do. Click one to open its page." },
        { title: "Searching for an event", text: "On an athlete's page, type in the event box to find an event by its name, date or place; the list scrolls." },
        { title: "Smaller improvements", text: "The menu shows counts on the order pages only, and All tasks lists the task before its project." },
      ],
      athlete: [
        { title: "Searching for an event", text: "On your athlete page, type in the event box to find an event by its name, date or place; the list scrolls." },
        { title: "A simpler menu", text: "Projects has left your menu: your tasks show the project they belong to. The Scrapbook has left your Dashboard, and you can remove or move its sections with Customize." },
      ],
      designer: [
        { title: "Dashboard widgets", text: "In Customize, Remove takes a section off your Dashboard, and Add a section brings it back. Counts now shows your open projects beside your tasks, and each counter can be moved or removed on its own." },
        { title: "A tidier menu", text: "The menu no longer shows counts beside My work, and the Scrapbook has left your Dashboard." },
      ],
    },
  },
  {
    version: "1.21.0",
    date: "2026-12-17",
    summary: "Add-ons for each style, and an order template with a sheet per style.",
    notes: {
      admin: [
        { title: "Add-ons for each style", text: "Each style on Prices has its own add-ons under its prices: Racer Jerseys has Hi-Vis, Heavyweight and the name print, and you can add Hats' or any other style's with Add add-on. Each has a US$ and an HK$ price, and is charged a piece, per order, or on every piece with a custom name." },
        { title: "Add-ons on orders", text: "An order's details show its add-ons by style, Edit has them to tick under each style, and the order history records changes. A ticked add-on is only charged on its own style's pieces." },
        { title: "Order template by style", text: "The order template has a sheet per style, with the style's add-ons to mark yes, then Names. Upload items reads them all and adds the add-ons marked yes to the order; older templates still work." },
      ],
      factory: [
        { title: "Add-ons by style", text: "An order's details show its add-ons with their style, for example Racer Jerseys: Heavyweight fabric." },
      ],
      club: [
        { title: "Add-ons for each style", text: "On Submit an order, each style in your order shows the add-ons you can choose for it, such as Hi-Vis or Heavyweight for Racer Jerseys. A ticked add-on is added to that style's pieces only." },
        { title: "Order template by style", text: "Download the order template now has a sheet per style. Fill in the quantities, type yes beside the add-ons you want, add names on the Names sheet, then upload it." },
      ],
    },
  },
  {
    version: "1.20.0",
    date: "2026-12-17",
    summary: "Files on bug reports, and item pictures back on phones.",
    notes: {
      admin: [
        { title: "Files on bug reports", text: "Bug reports take PDFs, Excel or CSV spreadsheets, Word documents and text files as well as screenshots: up to 5 per report, 10 MB each. Use Add files on a report, and click a file to download it." },
        { title: "Items by style", text: "The Items page shows each style in its own table, with the style's name above it, as on Prices." },
        { title: "Item pictures on phones", text: "Item pictures show again on phones, and fill the same square as an empty picture box everywhere." },
      ],
      factory: [
        { title: "Files on bug reports", text: "Bug reports take PDFs, Excel or CSV spreadsheets, Word documents and text files as well as screenshots: up to 5 per report, 10 MB each. Use Add files on a report, and click a file to download it." },
        { title: "Item pictures on phones", text: "Item pictures show again on phones, beside each line of your orders." },
      ],
      club: [
        { title: "Files on bug reports", text: "Bug reports take PDFs, Excel or CSV spreadsheets, Word documents and text files as well as screenshots: up to 5 per report, 10 MB each. Use Add files on a report, and click a file to download it." },
        { title: "Item pictures on phones", text: "Item pictures show again on phones, beside each order line and on Submit an order." },
      ],
      marketing: [{ title: "Files on bug reports", text: "Bug reports take PDFs, Excel or CSV spreadsheets, Word documents and text files as well as screenshots: up to 5 per report, 10 MB each. Use Add files on a report, and click a file to download it." }],
      designer: [{ title: "Files on bug reports", text: "Bug reports take PDFs, Excel or CSV spreadsheets, Word documents and text files as well as screenshots: up to 5 per report, 10 MB each. Use Add files on a report, and click a file to download it." }],
      athlete: [{ title: "Files on bug reports", text: "Bug reports take PDFs, Excel or CSV spreadsheets, Word documents and text files as well as screenshots: up to 5 per report, 10 MB each. Use Add files on a report, and click a file to download it." }],
    },
  },
  {
    version: "1.19.0",
    date: "2026-12-17",
    summary: "Styles with several items, HKD prices, discounts on orders, and Create a task.",
    notes: {
      admin: [
        { title: "Styles, items and genders", text: "Items now hold every gender they come in, each with its own item ID and front image, and belong to a style and a price group (e.g. Racer Jerseys, Group 1). Add and Edit item open over the Items list, and Styles and price groups is on the Items page too." },
        { title: "Price tiers per style", text: "Each style has its own quantity tiers on Prices, one table per style; its first tier is the style's minimum." },
        { title: "HKD prices", text: "An organization can be priced in USD or HKD: Edit its details to choose. Prices has an HK$ price under each US$ one, and an organization's orders and requests are priced in its currency. Reports show each order's currency and never add the two together." },
        { title: "Discounts on orders", text: "Order amount has Add discount: a % or an amount off, with a reason if you like. The total drops, the items keep their prices, and the club sees the Discount line." },
        { title: "Create a task", text: "Create a task sits next to Create an order on your Dashboard. Athletes and Dealers can now be given tasks, and Marketing and Dealer users create tasks too." },
        { title: "Smaller improvements", text: "Designers and Dealers can mark free times and meet on Availability. Adding an organization, factory or person asks for the person's own address. Upload items no longer needs the spreadsheet, and finds an order's OneDrive folder even when it was made by hand." },
      ],
      factory: [
        { title: "Items by style", text: "Order items name each item with its gender (e.g. Short Sleeve · Women), with its own picture when MARGEN has added one." },
      ],
      club: [
        { title: "Prices in your currency", text: "If MARGEN prices your organization in HKD, your orders and Submit an order show HK$ prices." },
        { title: "Discounts", text: "When MARGEN gives a discount on an order, Order amount shows it as a Discount line, with the lower total." },
        { title: "Items by style", text: "Submit an order groups items by style, and each item's gender has its own picture when MARGEN has added one." },
      ],
      marketing: [
        { title: "Create a task", text: "Create a task is on your Dashboard: give it to anyone who has tasks, in one of your projects or in none. You can change the tasks you create, and Given by me lists the ones you gave." },
        { title: "Meet Designers and Dealers", text: "Availability now includes Designers and Dealers, with All Designers and All Dealers when you invite a group." },
      ],
      designer: [
        { title: "Create tasks", text: "Add on My tasks makes a task for you, or for an admin or Marketing user at MARGEN. You can change the ones you create, and Given by me lists those you gave." },
        { title: "Availability", text: "You now have Availability: mark when you're free, and propose or answer meetings with MARGEN. Upcoming meetings shows on your Dashboard." },
      ],
      athlete: [
        { title: "Tasks", text: "MARGEN can now share tasks with you: they show under My tasks and on your Dashboard, where you tick them off and add notes." },
      ],
    },
  },
  {
    version: "1.18.0",
    date: "2026-12-16",
    summary: "Item pictures, Reply on Dashboard notes, and a tidier Contacts list.",
    notes: {
      admin: [
        { title: "Item pictures", text: "Each item can have a front image: on the item's page, Front image has Add image (or drop a picture on it), Replace and Remove. It shows on the Items list, beside each line of every order, and on Submit an order." },
        { title: "Reply from the Dashboard", text: "Notes and Mentions on your Dashboard have Reply: the page the note is on opens with the Notes box ready, the writer already tagged." },
        { title: "Contacts list", text: "Contacts opens with its filters first: choose a country, state or link, or search, or click Show all contacts. It loads 100 at a time and sorts by country, then name." },
        { title: "Counts on the Dashboard", text: "Counts is back on admins' Dashboards, starting with the number of open bug reports. Click it to open Bug reports." },
        { title: "Create an order from an organization", text: "An organization's page has Create an order, which starts a new order with that organization filled in." },
        { title: "Smaller improvements", text: "Bug reports no longer have In progress: your note sets a report to Waiting for reply, and the reporter's answer or Reopen puts it back to New. After a new version goes live, the app moves onto it by itself instead of showing an error." },
      ],
      factory: [
        { title: "Item pictures", text: "Order items shows a small picture of each item's front when MARGEN has added one." },
        { title: "Reply from the Dashboard", text: "Notes on your Dashboard has Reply: the page the note is on opens with its Notes box ready for your answer." },
        { title: "Smaller improvements", text: "After a new version goes live, the app moves onto it by itself instead of showing an error. A bug report you reopen goes back to New." },
      ],
      club: [
        { title: "Item pictures", text: "Your orders and Submit an order show a small picture of each item's front when MARGEN has added one." },
        { title: "Smaller improvements", text: "After a new version goes live, the app moves onto it by itself instead of showing an error. A bug report you reopen goes back to New." },
      ],
      marketing: [
        { title: "Reply from the Dashboard", text: "Notes and Mentions on your Dashboard have Reply: the page the note is on opens with the Notes box ready, the writer already tagged." },
        { title: "Smaller improvements", text: "After a new version goes live, the app moves onto it by itself instead of showing an error. A bug report you reopen goes back to New." },
      ],
      designer: [
        { title: "Reply from the Dashboard", text: "Notes and Mentions on your Dashboard have Reply: the task opens with its Notes box ready, the writer already tagged." },
        { title: "Smaller improvements", text: "After a new version goes live, the app moves onto it by itself instead of showing an error." },
      ],
      athlete: [
        { title: "Smaller improvements", text: "After a new version goes live, the app moves onto it by itself instead of showing an error. A bug report you reopen goes back to New." },
      ],
    },
  },
  {
    version: "1.17.0",
    date: "2026-12-16",
    summary: "Tag people in notes, Notes on more Dashboards, and messages from MARGEN.",
    notes: {
      admin: [
        { title: "Tag people in notes", text: "Type @ in any Notes box and pick a name. Each person tagged gets an email, and the note shows under Mentions on their Dashboard until they click Done. The list only offers people who can read that note." },
        { title: "Notes on more Dashboards", text: "Factory, Marketing and Designer users now have Notes on their Dashboard too: the newest notes others added on the pages they can see, each with a link, which they hide with \u00d7." },
        { title: "Messages for people", text: "Message, on Users, leaves someone a note shown in a blue bar at the top of every page until they click Got it, or until its Show until date. Users shows whether it's waiting or read." },
        { title: "Who's online", text: "Users has a Last seen column, with a green dot for people using the Dashboard right now, and an Actions column holding View as and Message." },
        { title: "Projects and labels", text: "Projects can be In progress as well as Active. Clicking a label opens a page of its projects and tasks. A project's Tasks shows its open and done counts, with done tasks crossed out at the bottom." },
        { title: "Smaller improvements", text: "A club user can belong to several organizations, through their contact. Add order can add a new organization without leaving it. A note on a task now emails the person it's for. The email log names what each email was about. Athletes can change their own clubs and sponsors." },
      ],
      factory: [
        { title: "Notes on your Dashboard", text: "Notes, on your Dashboard, lists the newest notes MARGEN added to your orders, each with a link to its order. Click \u00d7 to hide one; it stays on the order." },
        { title: "Messages from MARGEN", text: "MARGEN can now leave you a message, shown in a blue bar at the top of every page until you click Got it." },
        { title: "Projects and tasks", text: "Projects can be In progress. A project's Tasks shows its open and done counts, with done tasks crossed out at the bottom, and clicking a label lists everything with it. When MARGEN writes a note on a task given to you, you get an email." },
        { title: "Smaller improvements", text: "A task's back link returns to its project. Signing in works even when a pasted password has a space around it." },
      ],
      club: [
        { title: "Several organizations", text: "If you work with more than one organization, you now see all their orders, with an Organization column, and Submit an order asks which one it's for. My organization shows each of them." },
        { title: "Messages from MARGEN", text: "MARGEN can now leave you a message, shown in a blue bar at the top of every page until you click Got it." },
        { title: "Smaller improvements", text: "Signing in works even when a pasted password has a space around it." },
      ],
      marketing: [
        { title: "Tag people in notes", text: "Type @ in a Notes box and pick a name. They get an email, and the note shows under Mentions on their Dashboard. Notes you're tagged in show under Mentions on yours, until you click Done." },
        { title: "Notes on your Dashboard", text: "Notes lists the newest notes others added to athletes, projects and tasks, each with a link. Click \u00d7 to hide one." },
        { title: "Projects", text: "Projects can be In progress, and Projects opens on Open. Clicking a label lists its projects and tasks. A project's Tasks shows open and done counts, with done tasks crossed out at the bottom." },
        { title: "Smaller improvements", text: "MARGEN can leave you a message in a blue bar at the top of the page. A note on a task given to you now emails you. A task's back link returns to its project." },
      ],
      designer: [
        { title: "Your own guide", text: "The User guide now explains your design work, and What's new is in your menu." },
        { title: "Tag people in notes", text: "Type @ in a note on your task to tag an admin. Notes you're tagged in show under Mentions on your Dashboard, with an email, until you click Done." },
        { title: "Notes on your Dashboard", text: "Notes lists the newest notes others added to your tasks, each with a link. Click \u00d7 to hide one. When someone writes a note on your task, you also get an email." },
        { title: "Smaller improvements", text: "MARGEN can leave you a message in a blue bar at the top of the page. A project shows its done tasks crossed out, and clicking a label lists everything with it." },
      ],
      athlete: [
        { title: "Your clubs and sponsors", text: "On My athlete page, Edit under Clubs & sponsors now lets you change them yourself. Only your status is set by MARGEN." },
        { title: "Messages from MARGEN", text: "MARGEN can now leave you a message, shown in a blue bar at the top of every page until you click Got it." },
      ],
    },
  },
  {
    version: "1.16.0",
    date: "2026-12-15",
    summary: "See the app as someone else sees it, factory projects, and My factory and My organization pages.",
    notes: {
      admin: [
        { title: "View as", text: "On Users, View as opens a read-only tab showing the app exactly as that person sees it, for up to 30 minutes. Nothing can be changed from it, and the View as log at the bottom of Users lists who viewed as whom." },
        { title: "Factories run their own projects", text: "Factory users can now start projects for their factory and give its tasks to their colleagues or to you. These projects show the factory's name under Factory, and only admins delete them." },
        { title: "Marketing sees every project", text: "Marketing users now see every project and task, and add notes to any project. They still change only the projects they run." },
        { title: "My factory and My organization", text: "Factory and club users now have one page for their factory or organization, with its details, its contacts and who gets the emails. They can change its address and, for factories, its description, but not its name." },
        { title: "Smaller improvements", text: "Labels on the Dashboard sit right after each project and task name, the menu is more compact, and the View as bar is fluro green." },
      ],
      factory: [
        { title: "My factory", text: "My factory replaces Contacts in the menu. It shows your factory's details, which you can change with Edit (apart from its name), and your contacts, with who gets the emails." },
        { title: "Your own projects", text: "Add on Projects starts a project for your factory. Everyone at your factory can change it, add tasks for each other or for MARGEN, and add labels and notes." },
        { title: "Smaller improvements", text: "The menu is more compact." },
      ],
      club: [
        { title: "My organization", text: "My organization replaces Contacts in the menu. It shows your organization's details and address (Edit changes the address), where your orders ship, and your contacts, with who gets the emails." },
        { title: "Smaller improvements", text: "The menu is more compact." },
      ],
      marketing: [
        { title: "Every project and task", text: "Projects and Tasks now show everyone's projects and tasks, and All tasks is on Tasks. You can add notes to any project, but change only the ones you run and the tasks you're given." },
        { title: "Smaller improvements", text: "Labels on the Dashboard sit right after each project and task name, and the menu is more compact." },
      ],
    },
  },
  {
    version: "1.15.0",
    date: "2026-12-14",
    summary: "Coloured labels on projects and tasks, and orders that ship to the club's chosen address on their own.",
    notes: {
      admin: [
        { title: "Labels on projects and tasks", text: "Put coloured labels such as \"Shoot\" on projects and tasks from their forms, where New label makes one with its colour. They show as tags in the lists, on each page and on your Dashboard, and the All labels filter on Projects and Tasks shows only those with a label." },
        { title: "Manage labels", text: "Labels, under Settings, renames, recolours and deletes them." },
        { title: "Where orders ship", text: "Orders ship to, on an organization's page, shows where its orders go: its own address or one of its people's. Edit chooses it and changes the organization's address." },
        { title: "No address to choose again", text: "An order without delivery details takes its organization's address on its own, and changes with it while it's Received. In the delivery window the club's address is always first, with the default chosen." },
        { title: "Shipped addresses kept", text: "Once an order has shipped, its delivery details can't change, so it always shows where it went." },
        { title: "Smaller improvements", text: "All tasks lists Project before Task, without the Order column. Order items sits above Files on an order. Labels line up on the Dashboard. The welcome email for new accounts has a shorter first line." },
      ],
      factory: [
        { title: "Labels on tasks", text: "Tasks can now have coloured labels, set by MARGEN. They show next to the task, and the All labels filter on My tasks shows only those with a label." },
        { title: "Order page", text: "Order items now comes before Files, and a shipped order's delivery details stay as they were when it shipped." },
      ],
      club: [
        { title: "Where your orders ship", text: "Orders ship to, on your Contacts page, shows where your orders are sent: your organization's address or one of your contacts'. Edit chooses it and changes your organization's address." },
        { title: "No address to give again", text: "New orders ship there on their own, so you don't need to give the address for each order." },
        { title: "Order page", text: "Order items now comes before Files, and a shipped order's delivery details stay as they were when it shipped." },
      ],
      marketing: [
        { title: "Labels on projects and tasks", text: "Put coloured labels such as \"Shoot\" on the projects you run and their tasks; New label in the form makes one with its colour. They show as tags in the lists, on each page and on your Dashboard." },
        { title: "Filter by label", text: "Projects and Tasks have an All labels filter, to see only those with a label." },
      ],
    },
  },
  {
    version: "1.14.0",
    date: "2026-12-14",
    summary: "Add a factory or club with the person you deal with, see each person's sign-in at a glance, and friendlier contact pages.",
    notes: {
      admin: [
        { title: "Add with the person", text: "Add factory and Add organization now also ask who you deal with there, and can give them a sign-in at the same time. Factories have an address too." },
        { title: "People on factories and clubs", text: "People replaces Contacts: it shows who gets the emails and who can sign in, with Let them sign in, Add a person, and Remove from, which hands on the emails and switches off their sign-in." },
        { title: "Friendlier contact pages", text: "Under the name you see who they're with, with coloured labels for Gets the emails and their sign-in. Email, Call and Copy email sit by the name, and only the sections that apply are shown." },
        { title: "Sign-ins in more places", text: "Give an athlete a sign-in from their page. The Users page shows the person each account belongs to, and deleting a contact switches off their sign-in." },
        { title: "New checks", text: "Missing information now says when nobody at a factory can sign in, and suggests an address for factories and organizations." },
        { title: "Smaller improvements", text: "Fields you must fill in are marked with *. Find a person by typing when linking them. Filter Contacts by what they're linked to. The Scrapbook has bold, lists and links. Password and sign-in emails now look like the app's other emails." },
      ],
      factory: [
        { title: "Who gets the emails", text: "Your Contacts page now says Gets the emails, and Give them the emails chooses who gets MARGEN's emails." },
        { title: "Smaller improvements", text: "Fields you must fill in are marked with *, and password and sign-in emails now look like the app's other emails." },
      ],
      club: [
        { title: "Who gets the emails", text: "Your Contacts page now says Gets the emails, and Give them the emails chooses who gets MARGEN's emails." },
        { title: "Smaller improvements", text: "Fields you must fill in are marked with *, and password and sign-in emails now look like the app's other emails." },
      ],
      marketing: [
        { title: "Scrapbook formatting", text: "Use bold, italics, lists and links in your Scrapbook." },
        { title: "Smaller improvements", text: "Fields you must fill in are marked with *, and password and sign-in emails now look like the app's other emails." },
      ],
      athlete: [
        { title: "Smaller improvements", text: "Fields you must fill in are marked with *, and password and sign-in emails now look like the app's other emails." },
      ],
    },
  },
  {
    version: "1.13.0",
    date: "2026-12-14",
    summary: "Meet by call or in person, with several people at once, and add screenshots to bug reports.",
    notes: {
      admin: [
        { title: "Call or in person", text: "On Availability, mark each free time as Call (blue), In person (green) or Either (purple), and see how you can meet in each time that works." },
        { title: "Meetings with several people", text: "Under Meet with, choose one person, several, or All admins, All Marketing or Everyone. Each half hour shows the initials of who's free, and the page finds the times you're all free, or all but one." },
        { title: "Booked straight away", text: "A meeting is a call with its link or in person with its place, and everyone gets a calendar invite. Each person accepts or declines, you get an email with each answer, and only the person who proposed it can cancel it." },
        { title: "Marketing on Availability", text: "Marketing users now keep their free times and meet with admins and each other." },
        { title: "Screenshots on bug reports", text: "Add up to 5 pictures when reporting a bug, or more on the report later. Only you and the person who reported it see them." },
        { title: "Smaller improvements", text: "The Projects list starts with the soonest due. Request a quote opens in a window on the homepage. Messages show inside an open window instead of behind it. Add user asks for the name before the email, and project notes on the Dashboard say Project." },
      ],
      factory: [
        { title: "Screenshots on bug reports", text: "Add up to 5 pictures when reporting a bug, or more on the report later. Only you and MARGEN see them." },
        { title: "Smaller improvements", text: "Messages show inside an open window instead of behind it." },
      ],
      club: [
        { title: "Screenshots on bug reports", text: "Add up to 5 pictures when reporting a bug, or more on the report later. Only you and MARGEN see them." },
        { title: "Smaller improvements", text: "Messages show inside an open window instead of behind it." },
      ],
      marketing: [
        { title: "Availability", text: "Availability under My work finds a time to meet admins and other Marketing users. Mark your free times as Call, In person or Either." },
        { title: "Meetings with several people", text: "Choose one person or a group: each half hour shows the initials of who's free. A meeting is booked straight away with a calendar invite, and each person accepts or declines." },
        { title: "Upcoming meetings", text: "Your Dashboard shows the meetings you proposed or are going to." },
        { title: "Screenshots on bug reports", text: "Add up to 5 pictures when reporting a bug, or more on the report later." },
        { title: "Smaller improvements", text: "The Projects list starts with the soonest due. Messages show inside an open window instead of behind it." },
      ],
      athlete: [
        { title: "Screenshots on bug reports", text: "Add up to 5 pictures when reporting a bug, or more on the report later. Only you and MARGEN see them." },
      ],
    },
  },
  {
    version: "1.12.1",
    date: "2026-12-11",
    summary: "A simpler Dashboard, tidier pages, and athlete pages in clear sections.",
    notes: {
      admin: [
        { title: "Simpler Dashboard", text: "The counters are gone. My projects and Upcoming tasks now sit side by side; if you saved your own layout, use Customize, then Reset to usual, to get it." },
        { title: "Reports search when you ask", text: "Choose your filters, then click Search to see how many orders match. Nothing is looked up until you do." },
        { title: "Athlete pages in sections", text: "An athlete's page now has Athlete details (with first and last name), Clubs & sponsors, Contact and Kit, each with its own Edit." },
        { title: "Access levels explained", text: "The Users page now explains what a user is and what each access level sees." },
        { title: "Fewer buttons", text: "Import from Excel and Upload an order are gone, and so is Try the kit designer on the homepage." },
        { title: "Smaller improvements", text: "Section titles sit above their cards on every page, Status colors uses the full width, tables inside a card no longer have a second border, and Active badges are fluro green again." },
      ],
      factory: [
        { title: "Simpler Dashboard", text: "The counters are gone; Upcoming tasks and Orders by status stay." },
        { title: "Tidier pages", text: "Section titles sit above their cards, and tables inside a card no longer have a second border." },
      ],
      club: [
        { title: "Simpler Dashboard", text: "The counters are gone; Submit an order and the Scrapbook stay." },
        { title: "Tidier pages", text: "Section titles sit above their cards, including on Submit an order." },
      ],
      marketing: [
        { title: "Projects beside tasks", text: "Your Dashboard shows My projects and Upcoming tasks side by side." },
        { title: "Athlete pages in sections", text: "An athlete's page now has Athlete details (with first and last name), Clubs & sponsors, Contact and Kit, each with its own Edit." },
        { title: "Smaller improvements", text: "Section titles sit above their cards, and Active badges are fluro green again." },
      ],
      athlete: [
        { title: "Your page in sections", text: "Your page now has Athlete details, Clubs & sponsors, Contact and Kit. Each section you can change has its own Edit." },
      ],
    },
  },
  {
    version: "1.12.0",
    date: "2026-12-11",
    summary: "Projects for shared work, Mark shipped asks for the shipping details, and clearer record pages.",
    notes: {
      admin: [
        { title: "Projects", text: "A project gathers the tasks, notes, orders and calls of one piece of work, with an owner and a due date. Projects replace task groups, and your groups are now projects you own." },
        { title: "Who sees a project", text: "Marketing users run the projects they own or are a Delegate Admin of. Anyone given a task in one sees only its details and their own tasks. Only you and the order's factory see its orders." },
        { title: "Mark shipped asks for the details", text: "Marking an order shipped opens a window for the ship date, tracker and shipping method, with the date set to today." },
        { title: "Upload items", text: "Order items has an Upload items button. It reads a filled-in order template, adds or replaces the lines, and saves the file to the order's MARGEN Files." },
        { title: "A factory's orders at a glance", text: "A factory's page shows its orders by status, and each card opens that list for that factory. The order lists also have a factory filter." },
        { title: "Smaller improvements", text: "Each section has its own Edit, with its title above it, and short sections sit side by side on wide screens. Details sections are named after the record, such as Task details. Pictures can go in a new task or call before saving, and order IDs use the regular font." },
      ],
      factory: [
        { title: "Projects", text: "When MARGEN gives you a task in a project, Projects in the menu shows it, with its details, your tasks and your factory's orders in it." },
        { title: "Mark shipped asks for the details", text: "Marking an order shipped opens a window for the ship date, tracker and shipping method, with the date set to today." },
        { title: "Smaller improvements", text: "Each section's title sits above it, and short sections sit side by side on wide screens. Order IDs use the regular font." },
      ],
      club: [
        { title: "Clearer order pages", text: "Each section's title sits above it, and short sections sit side by side on wide screens." },
        { title: "Smaller improvements", text: "Order IDs use the regular font." },
      ],
      marketing: [
        { title: "Projects", text: "Start a project from Projects in the menu. You run the projects you own, and those you're made a Delegate Admin of: details, tasks, notes, history and calls." },
        { title: "Tasks by project", text: "My tasks can group your tasks by project. Your Dashboard shows My projects, then others due soon." },
        { title: "Project emails", text: "You get an email when you're made a project's owner or Delegate Admin, when someone adds a note to a project you run, and 3 days before it's due." },
        { title: "Smaller improvements", text: "Each section has its own Edit, with its title above it. Pictures can go in a new call's transcript before saving." },
      ],
      athlete: [
        { title: "Smaller improvements", text: "Edit sits on your Athlete details, and each section's title is above it." },
      ],
    },
  },
  {
    version: "1.11.0",
    date: "2026-12-11",
    summary: "Ready for prod, delivery details before production, and simpler order pages.",
    notes: {
      admin: [
        { title: "Ready for prod", text: "The Accepted order status is now called Ready for prod, and its button is Mark ready for prod. An order needs an organization and complete delivery details (recipient, phone and address) before it can be marked Ready for prod, so no order reaches a factory without them." },
        { title: "Delivery details in a window", text: "Add delivery details opens a window: choose the club's address or one of its contacts', or type an address for this order." },
        { title: "Clubs have an address", text: "An organization's Edit now has an address, with the recipient who takes deliveries there and their phone. You can choose it as an order's delivery address." },
        { title: "Organizations, easier to pick", text: "The Organization field searches as you type. An order without one shows Add organization, to pick a club or add a new one. Adding a club that's already there is refused, and similar names are suggested." },
        { title: "Simpler order pages", text: "Both statuses sit next to the order's name. Each section has its own Edit, and Order details opens in a window. Fields that are always empty before production are hidden until then. Links and status buttons are blue." },
        { title: "Smaller improvements", text: "Drop several files at once on an order's Files card, with a progress bar for each. A contact needs an email, and a phone once it has an address. The billing address is no longer asked for." },
      ],
      factory: [
        { title: "Delivery details on every order", text: "Every order you get now has its recipient, their phone and the delivery address under Order delivery." },
        { title: "Drop your files in", text: "Drop job sheets and templates straight onto Factory Files, several at once, with a progress bar for each." },
        { title: "Smaller improvements", text: "An order's statuses sit next to its name, and status buttons are blue. A contact needs an email, and a phone once it has an address." },
      ],
      club: [
        { title: "Ready for prod", text: "Your order's status reads Ready for prod once MARGEN has checked it and it's ready to go to the factory." },
        { title: "Smaller improvements", text: "Your order's statuses sit next to its name. A contact needs an email, and a phone once it has an address. The billing address is no longer asked for, and buttons that change a status are blue." },
      ],
      marketing: [
        { title: "Smaller improvements", text: "Buttons that change a status, such as Mark done on a task, are now blue." },
      ],
      athlete: [
        { title: "Smaller improvements", text: "If you give an address on your page, it now needs a phone number too, for deliveries." },
      ],
    },
  },
  {
    version: "1.10.0",
    date: "2026-12-10",
    summary: "Order files in OneDrive, Needed by and the race on orders, and a history on tasks, leads and bug reports.",
    notes: {
      admin: [
        { title: "Order files in OneDrive", text: "Each order's Files card keeps its artwork, your own files and the factory's job sheets in your OneDrive, in the order's own folder under the client's. Pick the client's folder once and the organization remembers it; files added straight in OneDrive show up too." },
        { title: "Job sheets from factories", text: "When a factory adds files to Factory Files, you get a Job sheet added email. Once you've checked the job sheet, Approve job sheet moves production from Received to Accepted. You can turn the email off on the Email page." },
        { title: "Needed by and the race", text: "Each order has a Needed by date and the race it's for: an event from Events, or another race with its name and date. Clubs give both when they send an order, and the factory and the club see them." },
        { title: "History on leads, tasks and bug reports", text: "Leads, tasks and bug reports show a History of what changed, when and by whom, like orders. An order's history now also lists the files added and deleted." },
        { title: "Smaller improvements", text: "The menu is a little wider, its foot is grouped into Help and Account, and on phones the top bar is just the logo and Menu. A page left open when a new version comes out now reloads by itself instead of showing an error." },
      ],
      factory: [
        { title: "Files on orders", text: "An order's Files card has the artwork from MARGEN to download, and Factory Files, where you add the job sheet and any templates with Add files. MARGEN checks the job sheet against the order and approves it, which moves production to Accepted." },
        { title: "Needed by and the race", text: "Each order shows when the club needs it in hand and the race it's for." },
        { title: "History on tasks", text: "A task shows a History of what changed, when and by whom." },
        { title: "Smaller improvements", text: "The menu's foot is grouped into Help and Account, and on phones the top bar is just the logo and Menu. A page left open when a new version comes out now reloads by itself instead of showing an error." },
      ],
      club: [
        { title: "Your order's artwork", text: "Once MARGEN adds it, your order's artwork is on its Files card, ready to download." },
        { title: "When you need it", text: "When you send an order, say when you need it in hand and, if you like, the race it's for. Both show on your order." },
        { title: "Smaller improvements", text: "Your bug reports show a History of what changed. The menu's foot is grouped into Help and Account, and on phones the top bar is just the logo and Menu. A page left open when a new version comes out now reloads by itself instead of showing an error." },
      ],
      marketing: [
        { title: "History on tasks", text: "Your tasks show a History of what changed, when and by whom." },
        { title: "Smaller improvements", text: "Your bug reports show a History of what changed. The menu's foot is grouped into Help and Account, and on phones the top bar is just the logo and Menu. A page left open when a new version comes out now reloads by itself instead of showing an error." },
      ],
      athlete: [
        { title: "Smaller improvements", text: "The menu's foot is grouped into Help and Account, and on phones the top bar is just the logo and Menu. A page left open when a new version comes out now reloads by itself instead of showing an error." },
      ],
    },
  },
  {
    version: "1.9.0",
    date: "2026-12-08",
    summary: "Pictures in call transcripts and tasks, and status changes that work the same on every page.",
    notes: {
      admin: [
        { title: "Pictures in transcripts and tasks", text: "Add pictures to a call's transcript or a task's description: click Picture, or paste or drop one in while editing. Only people who can see the call or task see them, and a picture you take out is deleted when you save." },
        { title: "Status changes, the same everywhere", text: "Every record shows its status next to its title, one main button for the usual next step (Accept order, Start production, Mark done, Mark fixed…) and a Status menu beside it for anything else." },
        { title: "Start production", text: "On an accepted order, Start production picks the factory and moves the order In production in one step. Order and production status are no longer in Edit, and Accept order says what's missing if the order isn't ready." },
        { title: "Turn a request into an order", text: "Turn into an order is now the main button at the top of a request, and opens in a window." },
        { title: "Calls under Marketing", text: "Calls moved from Clients to Marketing in the menu." },
        { title: "Smaller improvements", text: "Every email now has the MARGEN Customs logo at the top, and task emails show a formatted description as plain text. Buttons and labels read the same on every page." },
      ],
      factory: [
        { title: "Production in one click", text: "An order's page has a main button for the next production step (Move to Sewing, Mark shipped…), with a Production status menu beside it to go back a step." },
        { title: "Pictures in tasks", text: "A task's details can now include pictures, such as a photo of a print: open the task to see them." },
        { title: "Status next to the order", text: "Each order shows its status next to its name, at the top of its page." },
        { title: "Smaller improvements", text: "Every email now has the MARGEN Customs logo at the top, and buttons and labels read the same on every page." },
      ],
      club: [
        { title: "Status next to the order", text: "Each of your orders shows its status next to its name, at the top of its page." },
        { title: "Smaller improvements", text: "Every email now has the MARGEN Customs logo at the top, and buttons and labels read the same on every page." },
      ],
      marketing: [
        { title: "Pictures in call transcripts", text: "Add pictures to a call's transcript: click Picture, or paste or drop one in while editing. A picture you take out is deleted when you save." },
        { title: "Calls under Marketing", text: "Calls is now under Marketing in the menu, with Athletes and Events." },
        { title: "Tasks", text: "A task shows Mark done at the top, with a Status menu beside it, and its details can include pictures." },
        { title: "Smaller improvements", text: "Every email now has the MARGEN Customs logo at the top, and buttons and labels read the same on every page." },
      ],
      athlete: [
        { title: "Smaller improvements", text: "Every email now has the MARGEN Customs logo at the top, and buttons and labels read the same on every page." },
      ],
    },
  },
  {
    version: "1.8.0",
    date: "2026-12-08",
    summary: "A new look, a simpler menu, and delivery details on orders.",
    notes: {
      admin: [
        { title: "A new look", text: "The app, its emails and the home page before signing in are now black, white and warm off-white, with an ocean blue taken from the reef photo. Status colors don't change." },
        { title: "A simpler menu", text: "Pages are grouped by job: My work, Orders, Clients, Marketing, Production, Reports and Settings. Order requests is now Requests, first under Orders, and Reporting is now Reports. A closed group shows the count that needs attention." },
        { title: "Help at the foot of the menu", text: "The User guide, What's new and Bug reports are now small links at the foot of the menu, above your email." },
        { title: "Order delivery", text: "Each order has an Order delivery section with the recipient, phone, delivery address and a shipping note. Fill it in, or start from the club's default contact. The factory and the club see it." },
        { title: "Dashboard action bar", text: "Create an order and Upload an order now sit in a bar at the top of the Dashboard." },
        { title: "Smaller improvements", text: "Checklists on orders and records list only what's missing. An order can't be accepted until its organization has a default contact with an email, so clubs always hear about their orders." },
      ],
      factory: [
        { title: "A new look", text: "The app and its emails are now black, white and warm off-white, with an ocean blue taken from the reef photo. Status colors don't change." },
        { title: "A simpler menu", text: "The order pages are under Orders. The User guide, What's new and Bug reports are at the foot of the menu, under Help." },
        { title: "Delivery details", text: "An order's page shows where to ship it, in a new Order delivery section with the recipient, phone, address and a shipping note." },
      ],
      club: [
        { title: "A new look", text: "The app and its emails are now black, white and warm off-white, with an ocean blue taken from the reef photo. Status colors don't change." },
        { title: "A simpler menu", text: "The order pages are under Orders. The User guide, What's new and Bug reports are at the foot of the menu, under Help." },
        { title: "Submit an order from your Dashboard", text: "Submit an order is now a button at the top of your Dashboard, and the page uses the full screen width." },
        { title: "Delivery details", text: "Each of your orders shows where it will be delivered, in a new Order delivery section." },
      ],
      marketing: [
        { title: "A new look", text: "The app and its emails are now black, white and warm off-white, with an ocean blue taken from the reef photo. Status colors don't change." },
        { title: "A simpler menu", text: "Athletes and Events are now under Marketing. The User guide, What's new and Bug reports are at the foot of the menu, under Help." },
      ],
      athlete: [
        { title: "A new look", text: "The app and its emails are now black, white and warm off-white, with an ocean blue taken from the reef photo. Status colors don't change." },
        { title: "Help at the foot of the menu", text: "The User guide, What's new and Bug reports are now small links at the foot of the menu." },
      ],
    },
  },
  {
    version: "1.7.0",
    date: "2026-12-06",
    // Shown to every audience, factories included, so it doesn't mention prices.
    summary: "Custom names on jerseys, Hi-Vis and Heavyweight options on orders, Calls, and more.",
    notes: {
      admin: [
        { title: "Calls", text: "The new Calls page keeps the calls MARGEN schedules or has had: topic, date and time, status, who created it, the people on it (any contact or athlete, or someone new), a summary and a formatted transcript. Only admins and Marketing users see it." },
        { title: "Prices page", text: "The new Prices page under Entities holds the price per piece for each style, by quantity (every piece in the order counts, all styles together), and the extras: Hi-Vis, Heavyweight, name print and Design. Every change is recorded in its History." },
        { title: "Order amount", text: "Each order shows what it was sold at in a new Order amount section. Price it again at today's prices, add a design at the Prices page's price or your own, and add the shipping cost once it's known." },
        { title: "Custom names on jerseys", text: "An order line can carry a name to print on the jersey, so the same item and size can appear once per name. Edit a name right on the order page; changes show in its history." },
        { title: "Emails about tasks you gave", text: "You now get an email when someone else marks a task you gave done, or adds a note to it. Turn either off on Email Settings." },
        { title: "Smaller improvements", text: "Athletes are now contacts too: they show on the Contacts page, and an existing contact can be made an athlete. The Client access level is now called Club. The order report has Price before shipping, Shipping and Total columns. Task descriptions can have bold, italic, lists and links, labels in details are bold, and the Organizations page loads faster." },
      ],
      factory: [
        { title: "Custom names on jerseys", text: "An order's lines now show the name to print on each jersey, when there is one." },
        { title: "Order options", text: "An order's details show whether it's Hi-Vis or Heavyweight." },
        { title: "Formatted task descriptions", text: "Task descriptions can now have bold, italic, lists and links, and show in their own section on a task's page." },
      ],
      club: [
        { title: "See your price as you order", text: "Submit an order now shows the price as you fill it in. The price per piece depends on the number of pieces in your whole order; choose Hi-Vis or Heavyweight for the whole order." },
        { title: "Custom names on jerseys", text: "Add a name to print on each jersey with the Custom name box. The order template now has a Names sheet for this." },
        { title: "Your order amount", text: "Each of your orders shows its amount, with shipping added once it's known." },
        { title: "Club accounts", text: "Your account is now called a Club account. Nothing else changes." },
      ],
      marketing: [
        { title: "Calls", text: "The new Calls page in your menu keeps MARGEN's calls: add a call with its topic, date and time, the people on it, a summary and the transcript. Find anyone in contacts, or add someone new linked to their club or factory." },
        { title: "Athlete details", text: "An athlete's address now has separate street, city and postal code boxes, and a phone can be marked as WhatsApp." },
        { title: "Formatted task descriptions", text: "Task descriptions can now have bold, italic, lists and links." },
      ],
      athlete: [
        { title: "Your details", text: "Your address now has separate street, city and postal code boxes, and you can mark your phone as WhatsApp." },
      ],
    },
  },
  {
    version: "1.6.0",
    date: "2026-12-04",
    summary: "Tasks can now be given to Marketing and Designer users, and typed text is easier to read.",
    notes: {
      admin: [
        { title: "Tasks for Marketing and Designers", text: "In a task's Assigned to menu, you can now pick Marketing and Designer users, listed under their own headings. Like factory users, they see only their own tasks." },
        { title: "Easier-to-read text", text: "What you type in boxes, menus and date fields, and task titles in the lists, now show in regular weight instead of bold." },
      ],
      factory: [
        { title: "Easier-to-read text", text: "What you type in boxes, menus and date fields, and task titles on My tasks, now show in regular weight instead of bold." },
      ],
      club: [
        { title: "Easier-to-read text", text: "What you type in boxes, menus and date fields now shows in regular weight instead of bold." },
      ],
      marketing: [
        { title: "Your own tasks", text: "MARGEN's admins can now give you tasks. My tasks and your Dashboard list them: change their status, add notes and sort them into groups of your own." },
        { title: "Easier-to-read text", text: "What you type in boxes, menus and date fields now shows in regular weight instead of bold." },
      ],
      athlete: [
        { title: "Easier-to-read text", text: "What you type in boxes, menus and date fields now shows in regular weight instead of bold." },
      ],
    },
  },
  {
    version: "1.5.0",
    date: "2026-12-03",
    summary: "Sort your tasks into groups of your own, and see at a glance the tasks you gave other people.",
    notes: {
      admin: [
        { title: "Your own task groups", text: "On My tasks, switch to My groups to sort your tasks into groups you make, such as Factory or Products. Only you see your groups; rename or delete them there, and deleting a group keeps its tasks." },
        { title: "Choose a task's group", text: "Pick the group from the task's menu in My groups, under My group on the task's page, or when you add the task, where New group… makes one on the spot." },
        { title: "Tasks you gave others", text: "The new Given by me view lists the tasks you gave other people, by person, so you can see what each one still has to do." },
      ],
      factory: [
        { title: "Your own task groups", text: "On My tasks, switch to My groups to sort your tasks into groups you make. Only you see them; rename or delete them there, and deleting a group keeps its tasks." },
        { title: "Choose a task's group", text: "Pick the group from the task's menu in My groups, or under My group on the task's page." },
      ],
      club: [],
    },
  },
  {
    version: "1.4.0",
    date: "2026-11-30",
    summary: "Athletes get a full profile and their own page, and a new Events page keeps track of the races they go to.",
    notes: {
      admin: [
        { title: "Events for races", text: "A new Events page lists the races, upcoming ones first. Admin, Marketing, Athlete and Dealer users add them; you add athletes to a race on its page, or races on an athlete's page, and only admins delete them." },
        { title: "Athlete accounts linked", text: "On the Users page, choose which athlete an Athlete account belongs to. They then see and edit their own athlete page, except their clubs, sponsors and status, and say which races they're going to." },
        { title: "Everything about an athlete", text: "Athletes now have a date of birth, contact details, a delivery address, sizes, a name and colors for their jersey, clubs, sponsors, disciplines, and an Active or Former status. The athletes from MARGEN's athletes spreadsheet are already filled in." },
        { title: "Athlete history", text: "Each athlete's page lists every change to their details, with when it was made and by whom." },
        { title: "Athletes by where they're from", text: "The Athletes list is in sections, Hawaiians, then Tahitians, then other Americans, each with their flag and age." },
        { title: "Smaller improvements", text: "Active shows in fluo green and Disabled in red on the Users and Athletes lists. Athlete and Dealer users have a User guide of their own, and Athlete users now get What's new." },
      ],
      factory: [],
      club: [],
      marketing: [
        { title: "Events for races", text: "A new Events page lists the races, upcoming ones first. Add races, edit any of them, and add athletes to a race on its page, or races on an athlete's page." },
        { title: "Everything about an athlete", text: "Athletes now have a date of birth, contact details, a delivery address, sizes, a name and colors for their jersey, clubs, sponsors, disciplines, and an Active or Former status." },
        { title: "Athlete history", text: "Each athlete's page lists every change to their details, with when it was made and by whom." },
        { title: "Athletes by where they're from", text: "The Athletes list is in sections, Hawaiians, then Tahitians, then other Americans, each with their flag, age and an Active badge." },
      ],
      athlete: [
        { title: "Your athlete page", text: "My athlete page shows your details as MARGEN keeps them. Click Edit to update your date of birth, contact details, delivery address, sizes and what goes on your jersey." },
        { title: "Races you're going to", text: "Events lists the races: click I'm going on any race to add it to your athlete page, or I'm not going to take it off. If a race isn't there yet, click Add to add it." },
      ],
    },
  },
  {
    version: "1.3.0",
    date: "2026-11-30",
    summary: "Four new access levels for the people MARGEN works with, and Marketing accounts that look after the athletes.",
    notes: {
      admin: [
        { title: "Four new access levels", text: "On the Users page you can now give people the Dealer, Athlete, Marketing or Designer access level. They need no link to a factory or organization, and you disable or delete them like any other account." },
        { title: "Marketing users on Athletes", text: "Marketing users see every athlete, add and edit them, and read and add notes, which are emailed to you like admins' notes. They can't delete athletes, and delete only their own notes." },
        { title: "Dealer, Athlete and Designer for now", text: "Until MARGEN decides what they see, these accounts get only the Dashboard, the User guide and their own bug reports." },
        { title: "User guide for each level", text: "Your guide's access-level table covers the new levels, and Marketing users have a guide of their own with an Athletes section." },
      ],
      factory: [],
      club: [],
      marketing: [
        { title: "Athletes is yours", text: "Under Entities, Athletes lists every athlete. Add and edit them, and add notes about them, which MARGEN's admins get by email." },
        { title: "What's new", text: "This page, under About this app, now lists what changes for you in each version of the Dashboard." },
      ],
    },
  },
  {
    version: "1.2.0",
    date: "2026-11-30",
    summary: "Report problems from the new Bug reports page, find pages faster in a tidier menu, and use the Dashboard comfortably on your phone.",
    notes: {
      admin: [
        { title: "Bug reports", text: "Anyone can now report a problem with the app from Bug reports, under About this app. You see every report, can ask the person questions with notes (or keep a note for admins only), and mark it fixed or close it with a note that's emailed to them." },
        { title: "Bug report emails", text: "You get an email when someone reports a bug or adds a note to their report. The Dashboard counts the open ones." },
        { title: "A tidier menu", text: "Custom Orders now comes right after Dashboard. Factories, Organizations, Athletes, Contacts and Items are under Entities, and Tasks is now My tasks. Email settings and Email logs sit directly in Admin, and the User guide, What's new and Bug reports are under About this app." },
        { title: "Made for phones", text: "On a phone, every page fits the screen with no sideways scrolling, and the menu opens from the Menu button. Lists show each row as a card, and order pages and the Availability week fit the screen." },
        { title: "MARGEN Customs look", text: "The menu and sign-in page show the MARGEN Customs logo, and the menu's icons and version line are fluo green." },
        { title: "Back to marinegeneration.com", text: "A slim bar at the top of every page opens marinegeneration.com in a new tab." },
      ],
      factory: [
        { title: "Report a bug", text: "If something in the app doesn't work, report it from Bug reports, under About this app. MARGEN may ask you questions there, and you get an email when it's fixed." },
        { title: "A tidier menu", text: "Custom Orders now comes right after Dashboard, Tasks is now My tasks, and the User guide, What's new and Bug reports are under About this app." },
        { title: "Made for phones", text: "On a phone, every page fits the screen with no sideways scrolling, and the menu opens from the Menu button. Each order in a list shows as a card, and the Production buttons fit the screen." },
        { title: "MARGEN Customs look", text: "The menu and sign-in page show the MARGEN Customs logo, and the menu's icons and version line are fluo green." },
        { title: "Back to marinegeneration.com", text: "A slim bar at the top of every page opens marinegeneration.com in a new tab." },
      ],
      club: [
        { title: "Report a bug", text: "If something in the app doesn't work, report it from Bug reports, under About this app. MARGEN may ask you questions there, and you get an email when it's fixed." },
        { title: "A tidier menu", text: "Custom Orders now comes right after Dashboard, and the User guide, What's new and Bug reports are under About this app." },
        { title: "Made for phones", text: "On a phone, every page fits the screen with no sideways scrolling, and the menu opens from the Menu button. Each order in a list shows as a card." },
        { title: "MARGEN Customs look", text: "The menu and sign-in page show the MARGEN Customs logo, and the menu's icons and version line are fluo green." },
        { title: "Back to marinegeneration.com", text: "A slim bar at the top of every page opens marinegeneration.com in a new tab." },
      ],
    },
  },
  {
    version: "1.1.0",
    date: "2026-11-30",
    summary: "Shipping details before an order ships, production buttons on the order page, and a new look for the menu.",
    notes: {
      admin: [
        { title: "Shipping details before Shipped", text: "Factories can now only mark an order Shipped once it has a shipping method and a tracker. The actual shipping date is set to that day if it's empty, and none of the three can be removed afterwards." },
        { title: "Production as buttons", text: "On an order's page, production now shows as buttons: the current status, with the step before and after it. Click one to change it." },
        { title: "Simpler order page", text: "The Order and Factory menus at the top of an order are gone. Change an order's status or factory with Edit." },
        { title: "New look for the menu", text: "The menu is a darker green, with yellow icons, and the version shows at the bottom of the menu." },
      ],
      factory: [
        { title: "Shipping details before Shipped", text: "Before you mark an order Shipped, enter its shipping method and tracker under Shipping on the order's page. If you haven't entered the actual shipping date, it's set to the day you mark the order Shipped." },
        { title: "Production as buttons", text: "On an order's page, production now shows as buttons: the current status, with the step before and after it. Click one to change it." },
        { title: "Clearer Dashboard", text: "In Orders by status, In production and Shipped now take half the width each." },
        { title: "New look for the menu", text: "The menu is a darker green, with yellow icons, and the version shows at the bottom of the menu." },
      ],
      club: [
        { title: "New look for the menu", text: "The menu is a darker green, with yellow icons, and the version shows at the bottom of the menu." },
      ],
    },
  },
  {
    version: "1.0.0",
    date: "2026-11-29",
    summary: "The first numbered version of the MARGEN Dashboard. From now on, this page lists what's new in each version.",
    notes: {
      admin: [
        { title: "Orders from start to finish", text: "Add or import orders, accept them, assign a factory and follow production to shipping, with every change kept in the order's history." },
        { title: "Faster order lists", text: "Sorting, searching and Show more on the order lists now answer straight away, however many orders there are. Report downloads are about four times faster." },
        { title: "Clubs, factories and people", text: "Keep organizations, factories, contacts, athletes and leads, with notes on each. Quote requests from the website arrive as leads." },
        { title: "Team work", text: "Give tasks to each other and to factories, see when everyone is free on Availability, and follow it all on your Dashboard." },
        { title: "Emails and reports", text: "Choose which emails the app sends and see each one it sent. Download reports of orders and their items." },
      ],
      factory: [
        { title: "Your orders", text: "See the orders MARGEN assigns to your factory, keep their production status and shipping details up to date, and add your own order ID." },
        { title: "Faster order lists", text: "Sorting, searching and Show more on the order lists now answer straight away, however many orders there are." },
        { title: "Notes and tasks", text: "Write notes on an order for MARGEN, and find the tasks MARGEN gives you under Tasks." },
      ],
      club: [
        { title: "Follow your orders", text: "See every order for your organization, from confirmation to delivery, with how far production has got." },
        { title: "Submit an order", text: "Send a new order with its items and sizes from Submit an order in the menu." },
        { title: "Faster order lists", text: "Sorting, searching and Show more on the order lists now answer straight away." },
      ],
    },
  },
];

export const APP_VERSION = RELEASES[0].version;

// A release's notes for an audience, and the releases an audience has notes in.
export const notesFor = (release: Release, audience: NotesFor) => release.notes[audience] ?? [];
export const releasesFor = (audience: NotesFor) => RELEASES.filter((r) => notesFor(r, audience).length > 0);
