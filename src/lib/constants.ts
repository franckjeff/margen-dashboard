import { ALL_ROLES, type Role } from "./roles";

// The roles and their labels live in roles.ts.
export { ROLE_LABELS, type Role } from "./roles";
const EVERYONE: Role[] = ALL_ROLES;

// Must match the check constraint on leads.status.
export const LEAD_STATUSES: Record<string, string> = {
  new: "New",
  contacted: "Contacted",
  qualified: "Qualified",
  converted: "Converted",
  lost: "Lost",
};

// Must match the check constraint on tasks.status.
export const TASK_STATUSES: Record<string, string> = {
  todo: "To do",
  in_progress: "In progress",
  done: "Done",
};
export const TASK_TONES: Record<string, string> = { todo: "muted", in_progress: "yellow", done: "success" };
// Must match the check constraint on projects.status.
export const PROJECT_STATUSES: Record<string, string> = { active: "Active", in_progress: "In progress", done: "Done", archived: "Archived" };
export const PROJECT_TONES: Record<string, string> = { active: "yellow", in_progress: "orange", done: "success", archived: "muted" };
// Who a task can be given to, and so who has My tasks (the database's check_task() holds the same list).
export const TASK_ROLES = ["admin", "factory", "marketing", "designer", "athlete", "dealer"] as const satisfies readonly Role[];
// Who can create a task anywhere, e.g. with Create a task on the Dashboard (factory users add them in their projects).
export const TASK_CREATORS: readonly Role[] = ["admin", "marketing", "designer", "dealer"];
// Their headings in the Assigned to menu.
export const TASK_ROLE_HEADINGS: Record<(typeof TASK_ROLES)[number], string> = {
  admin: "Admins",
  factory: "Factory users",
  marketing: "Marketing",
  designer: "Designers",
  athlete: "Athletes",
  dealer: "Dealers",
};

// Must match the check constraint on bug_reports.status. Fixed and closed ones are done with; the person who
// reported one sees "Waiting for reply" as "Waiting for you".
export const BUG_STATUSES: Record<string, string> = {
  new: "New",
  waiting: "Waiting for reply",
  fixed: "Fixed",
  closed: "Closed",
};
export const BUG_TONES: Record<string, string> = { new: "orange", waiting: "accent", fixed: "success", closed: "muted" };
export const CLOSED_BUG_STATUSES = ["fixed", "closed"];
// Must match the check constraint on bug_reports.kind. A suggestion's Fixed reads Done.
export const BUG_KINDS: Record<string, string> = { bug: "Bug", feature: "Suggestion" };
export const SUGGESTION_STATUSES: Record<string, string> = { ...BUG_STATUSES, fixed: "Done" };

// Must match the check constraint on meeting_proposals.status.
// Must match the check constraints on meeting_people.answer, meeting_proposals.kind and availability_blocks.kind.
export const MEETING_ANSWERS: Record<string, string> = { invited: "No answer yet", accepted: "Going", declined: "Not going" };
export const MEETING_ANSWER_TONES: Record<string, string> = { invited: "yellow", accepted: "success", declined: "muted" };
export const MEETING_KINDS: Record<string, string> = { call: "Call", in_person: "In person" };
export const FREE_KINDS: Record<string, string> = { call: "Call", in_person: "In person", either: "Either" };

// An order's one status, the same steps for every factory. Must match the check constraint on orders.order_status and
// send-emails' templates.ts. "factory_accepted" reads Accepted: past changes hold an older "accepted" (Ready for prod).
export const ORDER_STATUSES: Record<string, string> = {
  new: "New",
  sent_to_factory: "Sent to factory",
  factory_accepted: "Accepted",
  artwork_approved: "Artwork approved",
  in_production: "In production",
  shipped: "Shipped",
  cancelled: "Cancelled",
};
// Orders still being worked on, as opposed to shipped or cancelled.
export const OPEN_ORDER_STATUSES = ["new", "sent_to_factory", "factory_accepted", "artwork_approved", "in_production"];
export const ORDER_TONES: Record<string, string> = {
  new: "orange",
  sent_to_factory: "yellow",
  factory_accepted: "yellow",
  artwork_approved: "yellow",
  in_production: "yellow",
  shipped: "success",
  cancelled: "danger",
};
// What a club sees: Received, In production (from the moment a factory has the order) and Shipped, or Cancelled. The
// steps in between are MARGEN's and the factory's.
export const CLUB_STATUSES: Record<string, string> = { new: "Received", in_production: "In production", shipped: "Shipped", cancelled: "Cancelled" };
export const clubStatus = (status: string) => (status in CLUB_STATUSES ? status : "in_production");
// The order pages in the menu, and the order statuses each one lists. Cancelled orders and archived
// ones (whatever their status) are on Archived instead.
export type OrderList = "customs" | "production-orders" | "shipped-orders";
export const ORDER_LISTS: Record<OrderList, string[]> = {
  customs: ["new"],
  "production-orders": ["sent_to_factory", "factory_accepted", "artwork_approved", "in_production"],
  "shipped-orders": ["shipped"],
};
// The page an order is listed on.
export const orderListOf = (o: { order_status: string; archived_at: string | null }): OrderList | "archived-orders" =>
  o.archived_at || o.order_status === "cancelled"
    ? "archived-orders"
    : ((Object.keys(ORDER_LISTS) as OrderList[]).find((l) => ORDER_LISTS[l].includes(o.order_status)) ?? "customs");

// Every size, in the order they're shown and sorted: kids, adult, waist, one size. Must match private.sizes() in the
// database (see the xxs_size migration). Each style picks its own sizes from these.
export const JUNIOR_SIZES = ["2", "4", "6", "8", "10", "12", "14", "16"];
export const ADULT_SIZES = ["XXS", "XS", "S", "M", "L", "XL", "2XL", "3XL", "4XL"];
export const WAIST_SIZES = ["30", "32", "34", "36"];
export const ONE_SIZE = "One Size";
export const SIZES = [...JUNIOR_SIZES, ...ADULT_SIZES, ...WAIST_SIZES, ONE_SIZE];
// A style's sizes, in the master order; a style with none chosen (or no style) can use every size.
export const sizesOf = (styleSizes?: readonly string[] | null) => {
  const own = SIZES.filter((s) => styleSizes?.includes(s));
  return own.length ? own : SIZES;
};

// A contact's address.
export const ADDRESS_FIELDS = ["address_line1", "address_line2", "city", "state", "postal_code", "country"] as const;
// The contact columns for its phone and addresses.
export const CONTACT_DETAIL_COLUMNS = ["phone", "whatsapp", ...ADDRESS_FIELDS].join(", ");
// The lead form's optional text fields. Its Message (leads.notes) is what they wrote with a quote request, shown but not edited.
export const LEAD_TEXT_FIELDS = ["organization_name", "email", "phone", "state", "country", "source"] as const;

// The Social calendar's posts: their types, categories, statuses and picture shapes (Meta's own).
export const POST_TYPES: Record<string, string> = { post: "Post", carousel: "Carousel", reel: "Reel", story: "Story" };
export const CATEGORIES: Record<string, string> = {
  product: "Product",
  athlete: "Athlete",
  story: "Story",
  team: "Team",
  event: "Event",
  community: "Community",
  eco: "Eco",
};
export const POST_STATUSES: Record<string, string> = {
  draft: "Draft",
  pending: "Pending approval",
  changes_requested: "Changes requested",
  approved: "Approved",
  scheduled: "Scheduled",
  posted: "Posted",
  not_selected: "Not selected",
};

export type Ratio = { label: string; width: number; height: number };
// "original" has no size of its own: it's the picture's (see frameOf).
export const RATIOS: Record<string, Ratio> = {
  "4:5": { label: "4:5", width: 1080, height: 1350 },
  "1:1": { label: "1:1", width: 1080, height: 1080 },
  "1.91:1": { label: "1.91:1", width: 1080, height: 566 },
  "9:16": { label: "9:16", width: 1080, height: 1920 },
  original: { label: "Original", width: 0, height: 0 },
};

export type PageName =
  | "dashboard"
  | "tasks"
  | "projects"
  | "availability"
  | "customs"
  | "production-orders"
  | "shipped-orders"
  | "order"
  | "archived-orders"
  | "order-requests"
  | "items"
  | "prices"
  | "factories"
  | "athletes"
  | "events"
  | "social"
  | "calls"
  | "leads"
  | "organizations"
  | "contacts"
  | "reports"
  | "users"
  | "email-settings"
  | "emails"
  | "app-errors"
  | "my-organization"
  | "my-factory"
  | "my-athlete"
  | "guide"
  | "whats-new"
  | "bugs"
  | "status-colors"
  | "labels"
  | "label";

// inMenu false: the page isn't in the menu, but the roles can still open it (from a button or a link).
export type Page = { name: PageName; label: string; roles: Role[]; group?: string; inMenu?: false; notInMenuFor?: Role[] };

// Menu order, and which roles see each page. The first visible page is the home page.
// Hiding a page here is only cosmetic: the database's access rules are what protect the data.
export const PAGES: Page[] = [
  { name: "dashboard", label: "Dashboard", roles: EVERYONE },
  // Consecutive pages with the same group sit under that heading in the menu. A group only one page of which a role
  // can see shows as that page alone. The menu is grouped by job: your own work, orders, clients, marketing,
  // production, then reports and settings; Help sits apart, beside the signed-in user (see MENU_FOOTER_GROUP).
  // An Athlete account's own athlete page, which it edits; the one it's linked to on the Users page. A Marketing account
  // linked to an athlete has it too (hasOwnAthletePage).
  { name: "my-athlete", label: "My athlete page", roles: ["athlete"] },
  // Shared work with an owner, a due date, tasks, notes and calls. Admins see every project; Marketing those
  // they own or help manage, and those with a task of theirs; Designer, Dealer and factory users only those with a task of
  // theirs. Athletes don't have it: their tasks show the project's name only.
  { name: "projects", label: "Projects", roles: TASK_ROLES.filter((r) => r !== "athlete"), group: "My work" },
  // To-dos admins give each other and factory, Marketing and Designer users, who see only theirs.
  { name: "tasks", label: "Tasks", roles: [...TASK_ROLES], group: "My work" },
  // When each admin is free this week and the two after, and the times that suit two of them.
  { name: "availability", label: "Availability", roles: ["admin", "marketing", "designer", "dealer"], group: "My work" },
  // Orders sent from the Order Entry page (#/order), waiting to be turned into orders: the inbox, so first.
  { name: "order-requests", label: "Requests", roles: ["admin"], group: "Orders" },
  // Factory users see only the orders assigned to their factory; club users only their organization's.
  // Orders are listed by status: new ones, those a factory has, and shipped ones. Each order opens at #/customs/<id>.
  // A factory only gets an order once it's sent to it, so its menu leaves New orders out.
  { name: "customs", label: "New orders", roles: ["admin", "factory", "club"], group: "Orders", notInMenuFor: ["factory"] },
  { name: "production-orders", label: "In production", roles: ["admin", "factory", "club"], group: "Orders" },
  { name: "shipped-orders", label: "Shipped", roles: ["admin", "factory", "club"], group: "Orders" },
  // Cancelled orders, and orders an admin has archived whatever their status; they leave the other pages.
  { name: "archived-orders", label: "Archived", roles: ["admin", "factory", "club"], group: "Orders" },
  // Signed-in clubs send orders with items and sizes here; admins can send one for a club.
  // Opened from the Dashboard's Submit an order button (clubs) and from Requests (admins), not the menu.
  { name: "order", label: "Submit an order", roles: ["admin", "club"], group: "Orders", inMenu: false },
  // A club user's own organization: where its orders ship, and its contacts (one of whom gets the app's emails).
  { name: "my-organization", label: "My organization", roles: ["club"] },
  // A factory user's own factory: its details, which they change apart from its name, and its contacts.
  { name: "my-factory", label: "My factory", roles: ["factory"] },
  // Everyone MARGEN sells to, from a first lead to a club.
  { name: "leads", label: "Leads", roles: ["admin"], group: "Clients" },
  { name: "organizations", label: "Organizations", roles: ["admin"], group: "Clients" },
  { name: "contacts", label: "Contacts", roles: ["admin"], group: "Clients" },
  // Calls with people (contacts, athletes included): scheduled ones, and past ones with a summary and transcript.
  { name: "calls", label: "Calls", roles: ["admin", "marketing"], group: "Marketing" },
  // Marketing users add and edit athletes and their notes, but don't delete them.
  { name: "athletes", label: "Athletes", roles: ["admin", "marketing"], group: "Marketing" },
  // Races: admins, Marketing, Athlete and Dealer accounts all see and add them.
  { name: "events", label: "Events", roles: ["admin", "marketing", "athlete", "dealer"], group: "Marketing" },
  // Instagram posts planned, reviewed and approved (see the social_calendar migration).
  { name: "social", label: "Social calendar", roles: ["admin", "marketing"], group: "Marketing" },
  // What MARGEN makes, who makes it, and what it costs.
  { name: "factories", label: "Factories", roles: ["admin"], group: "Production" },
  { name: "items", label: "Items", roles: ["admin"], group: "Production" },
  // The price per piece of each style by quantity, and the extras; clubs see the result as a quote when ordering.
  { name: "prices", label: "Prices", roles: ["admin"], group: "Production" },
  { name: "reports", label: "Reports", roles: ["admin"] },
  { name: "users", label: "Users", roles: ["admin"], group: "Settings" },
  // How the app sends emails, and the log of every email it sent.
  { name: "email-settings", label: "Email settings", roles: ["admin"], group: "Settings" },
  { name: "emails", label: "Email logs", roles: ["admin"], group: "Settings" },
  // Errors people hit in the app; the Dashboard shows a reminder when there are any.
  { name: "app-errors", label: "App errors", roles: ["admin"], group: "Settings" },
  // The color of each status badge, for everyone.
  { name: "status-colors", label: "Status colors", roles: ["admin"], group: "Settings" },
  { name: "labels", label: "Labels", roles: ["admin"], group: "Settings" },
  // One label's page, opened by clicking a label: the projects and tasks with it that the user sees.
  { name: "label", label: "Label", roles: [...TASK_ROLES], inMenu: false },
  // How the app works: a guide for admins, one for factory users and one for club users; admins can read all three.
  { name: "guide", label: "User guide", roles: EVERYONE, group: "Help" },
  // What changed in each version, for each kind of user (src/features/whatsNew/releases.ts).
  { name: "whats-new", label: "What's new", roles: ["admin", "factory", "club", "marketing", "athlete", "designer"], group: "Help" },
  // Problems with the app that anyone reports. Admins see every report; everyone else only their own.
  { name: "bugs", label: "Bugs & suggestions", roles: EVERYONE, group: "Help" },
];

// The group shown apart, under the menu beside the signed-in user, rather than in the menu itself.
export const MENU_FOOTER_GROUP = "Help";

// While a group is closed, its heading shows the count of the page that most needs attention, if any.
export const GROUP_HEADLINE_PAGE: Record<string, PageName> = { "My work": "tasks", Orders: "customs", Clients: "leads", Marketing: "social" };

// Whether an account has an athlete page of its own: every Athlete account, and a Marketing account linked to an athlete
// on the Users page, for someone who does both. It keeps everything Marketing sees and changes.
export const hasOwnAthletePage = (role: Role, athleteId?: string | null) => role === "athlete" || (role === "marketing" && Boolean(athleteId));

export const visiblePages = (role: Role, athleteId?: string | null) =>
  PAGES.filter((p) => p.roles.includes(role) || (p.name === "my-athlete" && hasOwnAthletePage(role, athleteId)));
