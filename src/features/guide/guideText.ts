import { ROLES, type Audience, type NotesFor, type Role } from "../../lib/roles";

// The audiences of the User guide and release notes (src/lib/roles.ts). Admins read their own, or either of the others.
export type { Audience } from "../../lib/roles";

// The release notes a role reads, or null for the roles with none of their own yet.
export const audienceOf = (role: Role): NotesFor | null => ROLES[role].releaseNotes;

// What each order status means for each audience, by the statuses that audience sees: a factory gets an order when it's
// sent to it, and a club sees fewer steps (CLUB_STATUSES).
export const ORDER_STATUS_MEANINGS: Record<Audience, Record<string, string>> = {
  admin: {
    new: "Not with a factory yet. Complete it, then send it to a factory.",
    sent_to_factory: "The factory has it. Check the job sheet or PI it adds, then approve it.",
    factory_accepted: "You've approved the job sheet or PI. The factory adds its artwork: check it, then approve it.",
    artwork_approved: "The factory can start production.",
    in_production: "Being made. The factory keeps the estimated shipping date current.",
    shipped: "On its way, with its shipping method and tracker. The club gets an email. Can be archived from here.",
    cancelled: "Won't go ahead. Final: a cancelled order can't be reopened.",
  },
  factory: {
    sent_to_factory: "A new order for you. Check its items and sizes, then add your job sheet or PI for MARGEN to approve.",
    factory_accepted: "MARGEN has approved your job sheet or PI. Add your artwork, and wait for MARGEN to approve it.",
    artwork_approved: "MARGEN has approved the artwork. You can start production.",
    in_production: "You're making it. Keep the estimated shipping date current.",
    shipped: "The order has left your factory.",
    cancelled: "The order won't go ahead. Stop any work on it.",
  },
  club: {
    new: "MARGEN has received your order and is checking it.",
    in_production: "Your order is with the factory. The estimated shipping date says when it should leave.",
    shipped: "Your order has shipped.",
    cancelled: "Your order won't go ahead.",
  },
};
