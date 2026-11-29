import type { Audience } from "../guide/guideText";

// The app's releases, newest first, with what changed for each kind of user, in plain words. The What's new page
// shows them and the menu's last line shows the newest version, which must match "version" in package.json. Written by
// the release-notes skill (.claude/skills/release-notes): each note says what people can now do or will notice,
// not how it was built. A release with no notes for an audience doesn't show for them.
export type ReleaseNote = { title: string; text: string };
export type Release = {
  version: string; // major.minor.patch
  date: string; // YYYY-MM-DD, the day it went live
  summary: string; // one line, for everyone
  notes: Record<Audience, ReleaseNote[]>;
};

export const RELEASES: Release[] = [
  {
    version: "1.0.0",
    date: "2026-11-29",
    summary: "The first numbered version of the MARGEN Dashboard. From now on, this page lists what's new in each version.",
    notes: {
      admin: [
        { title: "Orders from start to finish", text: "Add or import orders, accept them, assign a factory and follow production to shipping, with every change kept in the order's history." },
        { title: "Faster order lists", text: "Sorting, searching and Show more on the order lists now answer straight away, however many orders there are. Report downloads are about four times faster." },
        { title: "Clients, factories and people", text: "Keep organizations, factories, contacts, athletes and leads, with notes on each. Quote requests from the website arrive as leads." },
        { title: "Team work", text: "Give tasks to each other and to factories, see when everyone is free on Availability, and follow it all on your Dashboard." },
        { title: "Emails and reports", text: "Choose which emails the app sends and see each one it sent. Download reports of orders and their items." },
      ],
      factory: [
        { title: "Your orders", text: "See the orders MARGEN assigns to your factory, keep their production status and shipping details up to date, and add your own order ID." },
        { title: "Faster order lists", text: "Sorting, searching and Show more on the order lists now answer straight away, however many orders there are." },
        { title: "Notes and tasks", text: "Write notes on an order for MARGEN, and find the tasks MARGEN gives you under Tasks." },
      ],
      client: [
        { title: "Follow your orders", text: "See every order for your organization, from confirmation to delivery, with how far production has got." },
        { title: "Submit an order", text: "Send a new order with its items and sizes from Submit an order in the menu." },
        { title: "Faster order lists", text: "Sorting, searching and Show more on the order lists now answer straight away." },
      ],
    },
  },
];

export const APP_VERSION = RELEASES[0].version;

// The releases an audience has notes in.
export const releasesFor = (audience: Audience) => RELEASES.filter((r) => r.notes[audience].length > 0);
