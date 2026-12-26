import type { ListSort } from "../components/ListPage";
import { keepPreviousData, useInfiniteQuery, useQuery } from "@tanstack/react-query";
import type { PostgrestError } from "@supabase/supabase-js";
import { CONTACT_DETAIL_COLUMNS, OPEN_ORDER_STATUSES, ORDER_LISTS, type OrderList, type PageName, type Role } from "../lib/constants";
import { groupLabel, type AddonName, type PriceList } from "../features/prices/pricing";
import type { Database, Json, Tables } from "../lib/database.types";
import { byName, byPerson } from "../lib/format";
import { DbError, supabase, unwrap } from "../lib/supabase";

// Each table is fetched by its own query and cached under its own key, so a page only loads
// what it shows and a change only refetches what it touched (see INVALIDATES in mutations.ts).
// A record's own data (one order, its lines, its history, a record's notes) is cached under its table's key
// followed by the record, so refetching the table refetches it too.
// Only admins can read these tables, except that factory users can read their own factory, its
// orders, and those orders' lines and items (see the factory_users_see_their_orders migration).

export const keys = {
  profile: (userId: string) => ["profile", userId] as const,
  // Under the profile's key, so saving the profile refreshes it too.
  dashboardLayout: (userId: string) => ["profile", userId, "dashboardLayout"] as const,
  organizations: ["organizations"] as const,
  contacts: ["contacts"] as const,
  athletes: ["athletes"] as const,
  leads: ["leads"] as const,
  orders: ["orders"] as const,
  order: (id: string) => ["orders", id] as const,
  ordersOf: (column: "organization_id" | "factory_id", id: string) => ["orders", column, id] as const,
  orderList: (list: OrderList | "archived-orders", search: string, sort: OrderSort, factoryId = "") =>
    ["orders", "list", list, search, sort.column, sort.descending, factoryId] as const,
  openOrders: ["orders", "open"] as const,
  reportCount: (match: OrderMatch) => ["orders", "report", match] as const,
  orderIdSuggestions: (text: string) => ["orders", "idSuggestions", text] as const,
  // Under the orders' key, so any order change refreshes them.
  myOrderCounts: ["orders", "myCounts"] as const,
  factoryOrderCounts: (factoryId: string) => ["orders", "factoryCounts", factoryId] as const,
  orderEvents: ["orderEvents"] as const,
  orderHistory: (orderId: string) => ["orderEvents", orderId] as const,
  athleteEvents: ["athleteEvents"] as const,
  events: ["events"] as const,
  social: ["social"] as const,
  calls: ["calls"] as const,
  // Under the calls' key, so adding someone to a call refreshes who can be found too.
  contactDirectory: ["calls", "directory"] as const,
  callLinkOwners: ["calls", "owners"] as const,
  eventAthletes: ["events", "athletes"] as const,
  athleteHistory: (athleteId: string) => ["athleteEvents", athleteId] as const,
  recordEvents: ["recordEvents"] as const,
  recordHistory: (column: HistorySubject, id: string) => ["recordEvents", column, id] as const,
  items: ["items"] as const,
  // Under the items' key, so changing an item's style refreshes the order form too.
  orderEntryItems: ["items", "orderEntry"] as const,
  catalog: ["items", "catalog"] as const,
  prices: ["prices"] as const,
  // Under prices, so every price change refreshes it.
  priceHistory: ["prices", "history"] as const,
  // Under prices, so a change to the add-ons refreshes their names too.
  addonNames: ["prices", "addon-names"] as const,
  factories: ["factories"] as const,
  orderItems: ["orderItems"] as const,
  orderLines: (orderId: string) => ["orderItems", orderId] as const,
  notes: ["notes"] as const,
  notesAbout: (column: NoteSubject, id: string) => ["notes", column, id] as const,
  // Under the notes' key, so a new note shows on the Dashboard too.
  dashboardNotes: ["notes", "dashboard"] as const,
  // Under the notes' key, so a new note refreshes them.
  myMentions: ["notes", "mentions"] as const,
  mentionable: (column: string, id: string, adminsOnly: boolean) => ["mentionable", column, id, adminsOnly] as const,
  scrapbook: ["scrapbook"] as const,
  orderRequests: ["orderRequests"] as const,
  orderPrices: ["orderPrices"] as const,
  orderPrice: (orderId: string) => ["orderPrices", orderId] as const,
  appErrors: ["appErrors"] as const,
  emails: ["emails"] as const,
  emailSettings: ["emailSettings"] as const,
  myContacts: ["myContacts"] as const,
  users: ["users"] as const,
  // Messages for people, from the Users list (all of them, for admins), and the signed-in person's own.
  userMessages: ["userMessages"] as const,
  myMessage: (userId: string) => ["myMessage", userId] as const,
  statusColors: ["statusColors"] as const,
  tasks: ["tasks"] as const,
  labels: ["labels"] as const,
  // Under the projects key: a project's orders refresh with it.
  projects: ["projects"] as const,
  projectPeople: ["projects", "people"] as const,
  availability: ["availability"] as const,
  meetings: ["meetings"] as const,
  bugReports: ["bugReports"] as const,
  // Under the reports key, so a change to a report refreshes them too.
  bugErrors: (bugId: string) => ["bugReports", bugId, "errors"] as const,
};

// disabled: an admin disabled the account; it keeps its profile but has no access.
// mustChangePassword: they still have the temporary password from their welcome email.
export type Profile = { role: Role | null; automation: boolean; firstName: string | null; disabled: boolean; mustChangePassword: boolean };
export type LinkedContact = Pick<Tables<"contacts">, "id" | "first_name" | "last_name" | "email" | "phone" | "whatsapp" | "address_line1" | "city" | "country"> & {
  is_default: boolean;
};
export type LinkedOrganization = Pick<Tables<"organizations">, "id" | "name" | "state" | "country"> & { is_default: boolean };
export type LinkedFactory = Pick<Tables<"factories">, "id" | "name" | "country"> & { is_default: boolean };
// The counts after each record's own columns are worked out by the database (see the list_summaries migration;
// organizations' counts come from organization_counts).
// onedrive_path is only read where it's used (the order's Files card).
export type Organization = Omit<Tables<"organizations">, "onedrive_path"> & {
  contacts: LinkedContact[];
  order_count: number;
  // Orders neither cancelled nor archived, and linked club accounts: either one stops a delete.
  open_order_count: number;
  account_count: number;
};
// athlete: the athlete this contact is, if any (an athlete has exactly one contact).
export type Contact = Tables<"contacts"> & { organizations: LinkedOrganization[]; factories: LinkedFactory[]; athlete: { id: string } | null };
// An athlete is a person, whose name, email, phone and address are their contact's (see the athletes_as_contacts
// migration). The app reads them as the athlete's own.
const ATHLETE_PERSON = "first_name, last_name, email, phone, whatsapp, address_line1, address_line2, city, postal_code, state, country";
export type AthletePerson = Pick<
  Tables<"contacts">,
  "first_name" | "last_name" | "email" | "phone" | "whatsapp" | "address_line1" | "address_line2" | "city" | "postal_code" | "state" | "country"
>;
// Their profile photo's files: the full one and the small copy for lists (see the athlete_photos migration).
type AthletePhotos = { photo_id?: string | null; small_photo_id?: string | null };
export type Athlete = Tables<"athletes"> & AthletePerson & AthletePhotos;
const NO_PERSON: AthletePerson = {
  first_name: "", last_name: "", email: null, phone: null, whatsapp: false, address_line1: null, address_line2: null, city: null, postal_code: null, state: null, country: null,
};
function withPerson<T extends object>({ contact, ...rest }: T & { contact: Partial<AthletePerson> | null }) {
  return { ...rest, ...NO_PERSON, ...contact };
}
const byAthleteName = (a: Pick<Athlete, "first_name" | "last_name">, b: Pick<Athlete, "first_name" | "last_name">) =>
  `${a.last_name} ${a.first_name}`.localeCompare(`${b.last_name} ${b.first_name}`);
export type Lead = Tables<"leads">;
// Only the order page fetches the delivery details (useOrder), so lists and reports don't have them.
type DeliveryField = Extract<keyof Tables<"orders">, `delivery_${string}`>;
// Only an order's own page reads these and the delivery details.
type PageField = DeliveryField | "delivery_from_organization" | "needed_by" | "event_id" | "race_date" | "race_name" | "onedrive_path" | "onedrive_folder_id";
export type Order = Omit<Tables<"orders">, "created_at" | "sent_to_factory_at" | PageField> &
  Partial<Pick<Tables<"orders">, PageField>> & {
  created_at: string;
  // currency: what the organization's orders are priced in today (see the currencies migration).
  organization: { id: string; name: string; currency?: string } | null;
  factory: { id: string; name: string } | null;
  pieces: number;
  // Whether the organization's default contact has an email, so they're told when the order ships.
  has_contact_email: boolean;
};
// One item in one gender, with its own code: what order lines are made of (see the styles_items_genders migration).
// Its name ("Short Sleeve · Women") and price group come from its item (catalog). image_id: this gender's front
// image (see the item_images_per_gender migration), or null when it has none.
export type Item = Tables<"items"> & {
  order_count: number;
  pieces: number;
  catalog: { id: string; name: string; style_id: string } | null;
  image_id?: string | null;
};
// An item as admins see it on the Items page: its style, its price group, and its genders with their codes and
// front images.
export type CatalogItem = Tables<"catalog_items"> & {
  genders: { id: string; gender: string; item_code: string; image_id: string | null }[];
  order_count: number;
  pieces: number;
};
export type Factory = Tables<"factories"> & { contacts: LinkedContact[]; order_count: number; open_order_count: number };
// A factory or club user's own contacts (see the emails_to_default_contacts migration).
export type MyContact = Omit<Tables<"contacts">, "created_at"> & { owner_id: string; is_default: boolean };
export type OrderLine = Pick<Tables<"order_items">, "id" | "order_id" | "item_id" | "size" | "quantity" | "custom_name">;
export type OrderEvent = Pick<Tables<"order_events">, "id" | "order_id" | "action" | "changed_at" | "changed_by_name"> & {
  changes: Record<string, { from?: unknown; to?: unknown }>;
  author: { email: string | null } | null;
};
// A race. attending counts the athletes going that the signed-in user may see (an athlete sees only themselves).
// attending: how many athletes are going; athleteIds: which (only those the user may see: none for a club or dealer,
// just themselves for an athlete).
export type RaceEvent = Tables<"events"> & { attending: number; athleteIds: string[] };
export type EventAthlete = { event_id: string; athlete_id: string; athlete: Pick<Athlete, "id" | "first_name" | "last_name" | "state" | "country"> | null };
export type AthleteRace = { event_id: string; event: Pick<RaceEvent, "id" | "name" | "event_date" | "end_date" | "state" | "country"> | null };
export type PriceEvent = Pick<Tables<"price_events">, "id" | "kind" | "subject" | "action" | "changed_at" | "changed_by_name"> & {
  changes: Record<string, { from?: unknown; to?: unknown }>;
  author: { email: string | null } | null;
};
export type AthleteEvent = Pick<Tables<"athlete_events">, "id" | "athlete_id" | "action" | "changed_at" | "changed_by_name"> & {
  changes: Record<string, { from?: unknown; to?: unknown }>;
  author: { email: string | null } | null;
};
// The records whose changes are kept in record_events: one column each.
export type HistorySubject = "lead_id" | "task_id" | "bug_report_id" | "project_id" | "social_post_id";
export type RecordEvent = Pick<Tables<"record_events">, "id" | "action" | "changed_at" | "changed_by_name"> & {
  changes: Record<string, { from?: unknown; to?: unknown }>;
  author: { email: string | null } | null;
};
export type Note = Pick<
  Tables<"notes">,
  "id" | "contact_id" | "athlete_id" | "factory_id" | "organization_id" | "order_id" | "lead_id" | "task_id" | "bug_report_id" | "project_id" | "social_post_id" | "body" | "created_at" | "created_by" | "author_name" | "from_factory" | "admins_only"
> & {
  author: { email: string | null } | null;
  // The name of what the note is about, so the Dashboard needn't load every contact, athlete, organization and factory.
  contact: { first_name: string; last_name: string } | null;
  athlete: { first_name: string; last_name: string } | null;
  organization: { name: string } | null;
  factory: { name: string } | null;
  order: { margen_order_id: string } | null;
  lead: { first_name: string; last_name: string } | null;
  task: { title: string; number: number } | null;
  bug: { title: string } | null;
  project: { name: string } | null;
  social: { title: string } | null;
  // The people tagged with @ in it, by the name it shows.
  mentions?: { user_id: string; mentioned_name: string }[];
};
// The columns that say what a note is about; a note has exactly one of them.
export type NoteSubject =
  | "contact_id"
  | "athlete_id"
  | "factory_id"
  | "organization_id"
  | "order_id"
  | "lead_id"
  | "task_id"
  | "bug_report_id"
  | "project_id"
  | "social_post_id";
export type User = Pick<Tables<"profiles">, "id" | "email" | "first_name" | "last_name" | "muted_email_kinds" | "automation" | "works_for" | "factory_id" | "organization_id" | "athlete_id" | "contact_id" | "created_at" | "disabled_at"> & {
  role: Role;
  last_sign_in_at: string | null;
  // When they last had the app open, or else last signed in (admins only; null for people who never signed in).
  last_seen_at: string | null;
};

// The signed-in user's access level and first name. A missing profile row means no access.
export function useProfile(userId: string) {
  return useQuery({
    queryKey: keys.profile(userId),
    queryFn: async (): Promise<Profile> => {
      const { data, error } = await supabase.from("profiles").select("role, automation, first_name, disabled_at, must_change_password").eq("id", userId).maybeSingle();
      if (error) throw new DbError(error);
      return { role: (data?.role as Role | undefined) ?? null, automation: data?.automation ?? false, firstName: data?.first_name ?? null, disabled: Boolean(data?.disabled_at), mustChangePassword: data?.must_change_password ?? false };
    },
  });
}

// How the signed-in user arranged their Dashboard (see features/dashboard/layout.ts); null for the usual layout.
export function useDashboardLayout(userId: string) {
  return useQuery({
    queryKey: keys.dashboardLayout(userId),
    queryFn: async (): Promise<Json | null> => {
      const { data, error } = await supabase.from("profiles").select("dashboard_layout").eq("id", userId).maybeSingle();
      if (error) throw new DbError(error);
      return data?.dashboard_layout ?? null;
    },
  });
}

const LINKED_CONTACT = "id, first_name, last_name, email, phone, whatsapp, address_line1, city, country";

// Link rows to contacts, as organizations and factories embed them.
type ContactLinks = { is_default: boolean; contacts: Omit<LinkedContact, "is_default"> | null }[];

// Flattens link rows so each linked contact carries the link's is_default flag.
const flattenContacts = (links: ContactLinks): LinkedContact[] =>
  links
    .filter((l) => l.contacts)
    .map((l) => ({ ...l.contacts!, is_default: l.is_default }))
    .sort(byPerson);

export function useOrganizations() {
  return useQuery({
    queryKey: keys.organizations,
    queryFn: async (): Promise<Organization[]> => {
      // The organizations, and every organization's counts in one request: counting them one organization at a time
      // grows slow as orders are added (see the organization_counts migration).
      const [rows, counts] = await Promise.all([
        supabase
          .from("organizations")
          .select(`id, name, currency, recipient_name, recipient_phone, address_line1, address_line2, city, postal_code, state, country, ship_to_contact_id, created_at, organization_contacts(is_default, contacts(${LINKED_CONTACT}))`)
          .order("name")
          .then(unwrap),
        supabase.rpc("organization_counts").then(unwrap),
      ]);
      const countsOf = new Map(counts.map((c) => [c.organization_id, c]));
      return rows.map(({ organization_contacts: links, ...o }) => {
        const c = countsOf.get(o.id);
        return {
          ...o,
          contacts: flattenContacts(links as ContactLinks),
          order_count: c?.order_count ?? 0,
          open_order_count: c?.open_order_count ?? 0,
          account_count: c?.account_count ?? 0,
        } as Organization;
      });
    },
  });
}

// A contact's columns, with the organizations and factories they're with and whether they're an athlete.
const CONTACT_SELECT = `id, first_name, last_name, email, created_at, ${CONTACT_DETAIL_COLUMNS}, organization_contacts(is_default, organizations(id, name, state, country)), factory_contacts(is_default, factories(id, name, country)), athletes(id)`;
type ContactRow = Tables<"contacts"> & {
  organization_contacts: { is_default: boolean; organizations: Omit<LinkedOrganization, "is_default"> | null }[];
  factory_contacts: { is_default: boolean; factories: Omit<LinkedFactory, "is_default"> | null }[];
  athletes: { id: string }[] | { id: string } | null;
};
const toContact = ({ organization_contacts: orgLinks, factory_contacts: factoryLinks, athletes, ...c }: ContactRow): Contact => ({
  ...c,
  athlete: (Array.isArray(athletes) ? athletes[0] : athletes) ?? null,
  organizations: orgLinks
    .filter((l) => l.organizations)
    .map((l) => ({ ...l.organizations!, is_default: l.is_default }))
    .sort(byName),
  factories: factoryLinks
    .filter((l) => l.factories)
    .map((l) => ({ ...l.factories!, is_default: l.is_default }))
    .sort(byName),
});

// Every contact the signed-in person can see. For pickers (adding someone already in the Dashboard); the Contacts
// list itself uses useContactList, which loads a page at a time.
export function useContacts() {
  return useQuery({
    queryKey: keys.contacts,
    queryFn: async (): Promise<Contact[]> =>
      (unwrap(await supabase.from("contacts").select(CONTACT_SELECT).order("last_name").order("first_name")) as unknown as ContactRow[]).map(toContact),
  });
}

// One contact, for their own page.
export function useContact(id: string) {
  return useQuery({
    queryKey: [...keys.contacts, "one", id],
    queryFn: async (): Promise<Contact | null> => {
      const row = unwrap(await supabase.from("contacts").select(CONTACT_SELECT).eq("id", id).maybeSingle()) as unknown as ContactRow | null;
      return row ? toContact(row) : null;
    },
  });
}

// What the Contacts list is narrowed to. linked: "" any, "none" nothing, or "organization", "factory", "athlete".
export type ContactFilter = { country: string; state: string; linked: string };
const CONTACT_SORTS = {
  first_name: "sort_first_name",
  last_name: "sort_last_name",
  email: "sort_email",
  location: "sort_location",
  linked: "sort_linked",
} as const;
const CONTACT_LIST_PAGE = 100;
// No place: the contacts with none.
export const NO_PLACE = "-";

// The Contacts list, filtered, searched and sorted by the database, 100 at a time (fetchNextPage for more). Unless a
// column is chosen it's by country (A to Z, none last), then first name. Asks for nothing until `enabled`: the page
// starts empty until a filter or search is chosen, so it stays quick with thousands of contacts.
export function useContactList(filter: ContactFilter, search: string, sort: ListSort, enabled: boolean) {
  const column: string | undefined = CONTACT_SORTS[sort.column as keyof typeof CONTACT_SORTS];
  return useInfiniteQuery({
    queryKey: [...keys.contacts, "list", filter, search, sort],
    enabled,
    initialPageParam: 0,
    placeholderData: keepPreviousData,
    queryFn: async ({ pageParam }): Promise<{ contacts: Contact[]; total: number }> => {
      let query = supabase.from("contact_list").select(CONTACT_SELECT, pageParam ? undefined : { count: "exact" });
      if (filter.country === NO_PLACE) query = query.is("sort_country", null);
      else if (filter.country) query = query.eq("country", filter.country);
      if (filter.state === NO_PLACE) query = query.or("state.is.null,state.eq.");
      else if (filter.state) query = query.eq("state", filter.state);
      if (filter.linked === "none") query = query.eq("has_organization", false).eq("has_factory", false).eq("is_athlete", false);
      if (filter.linked === "organization") query = query.eq("has_organization", true);
      if (filter.linked === "factory") query = query.eq("has_factory", true);
      if (filter.linked === "athlete") query = query.eq("is_athlete", true);
      if (search) query = query.ilike("search_text", likeText(search));
      if (column) query = query.order(column, { ascending: !sort.descending, nullsFirst: false });
      const { data, count, error } = await query
        .order("sort_country", { ascending: true, nullsFirst: false })
        .order("sort_first_name")
        .order("sort_last_name")
        .order("id")
        .range(pageParam, pageParam + CONTACT_LIST_PAGE - 1)
        .overrideTypes<ContactRow[], { merge: false }>();
      if (error) throw new DbError(error);
      return { contacts: data.map(toContact), total: count ?? 0 };
    },
    getNextPageParam: (last, pages) => {
      const loaded = pages.reduce((n, page) => n + page.contacts.length, 0);
      return last.contacts.length === CONTACT_LIST_PAGE && loaded < pages[0].total ? loaded : null;
    },
  });
}

// The countries, and states within them, that contacts have, with how many: the Contacts list's filters.
export function useContactPlaces() {
  return useQuery({
    queryKey: [...keys.contacts, "places"],
    queryFn: async () => unwrap(await supabase.rpc("contact_places")),
  });
}

export function useAthletes() {
  return useQuery({
    queryKey: keys.athletes,
    queryFn: async (): Promise<Athlete[]> =>
      unwrap(
        await supabase
          .from("athletes")
          .select(`*, contact:contacts(${ATHLETE_PERSON}), photos:files(id, photo_size)`),
      )
        .map(({ photos, ...a }) => {
          const photo = (size: string) => photos.find((p) => p.photo_size === size)?.id ?? null;
          return { ...withPerson(a), photo_id: photo("full"), small_photo_id: photo("small") };
        })
        .sort(byAthleteName),
  });
}

// Newest leads first.
export function useLeads() {
  return useQuery({
    queryKey: keys.leads,
    queryFn: async (): Promise<Lead[]> =>
      unwrap(await supabase.from("leads").select("*").order("created_at", { ascending: false })),
  });
}

// An order's columns, with the linked organization's and factory's names, from orders or the order_list view (where
// order_has_contact_email is a column). The client's types don't know the database's computed column
// (has_contact_email on orders), so the orders queries type their rows themselves.
// An order's columns without has_contact_email, which the database works out one order at a time: reports leave it out.
const ORDER_REPORT_COLUMNS =
  "id, margen_order_id, factory_order_id, order_status, organization_id, organization_name, factory_id, estimated_ship_date, actual_ship_date, shipping_method, tracking_number, archived_at, created_at, organization:organizations(id, name, currency), factory:factories(id, name), pieces, addon_ids";
const ORDER_COLUMNS = `${ORDER_REPORT_COLUMNS}, has_contact_email:order_has_contact_email`;

// What the lists show an order as: with the delivery details it needs before it can be sent to a factory, so they can say
// whether it's ready (see readiness.ts).
const ORDER_LIST_COLUMNS = `${ORDER_COLUMNS}, delivery_name, delivery_phone, delivery_address_line1, delivery_city, delivery_country`;

// Where an order goes. Only its page reads them all: the lists read the ones above, reports none.
const DELIVERY_COLUMNS =
  "delivery_name, delivery_phone, delivery_address_line1, delivery_address_line2, delivery_city, delivery_state, delivery_postal_code, delivery_country, delivery_note, delivery_from_organization";

// When the club needs the order, and the race it's for. Only the order's page reads them.
const RACE_COLUMNS = "needed_by, event_id, race_date, race_name";

// One order, for its page, with its delivery details; null when it doesn't exist or the user can't see it.
export function useOrder(id: string) {
  return useQuery({
    queryKey: keys.order(id),
    queryFn: async (): Promise<Order | null> =>
      unwrap(await supabase.from("orders").select(`${ORDER_COLUMNS}, ${DELIVERY_COLUMNS}, ${RACE_COLUMNS}`).eq("id", id).maybeSingle().overrideTypes<Order | null, { merge: false }>()),
  });
}

// An organization's or a factory's orders, newest first.
export function useOrdersOf(column: "organization_id" | "factory_id", id: string) {
  return useQuery({
    queryKey: keys.ordersOf(column, id),
    queryFn: async (): Promise<Order[]> =>
      unwrap(
        await supabase.from("orders").select(ORDER_LIST_COLUMNS).eq(column, id).order("created_at", { ascending: false }).overrideTypes<Order[], { merge: false }>(),
      ),
  });
}

// The orders a list shows: the order page's statuses, archived orders aside; or, on Archived, cancelled
// orders and archived ones. Must match orderListOf in constants.ts. A filter for .or().
const orderListFilter = (list: OrderList | "archived-orders") =>
  list === "archived-orders" ? "archived_at.not.is.null,order_status.eq.cancelled" : `and(archived_at.is.null,order_status.in.(${ORDER_LISTS[list].join(",")}))`;

// The columns an order list can be sorted by (see SortHeader), and what the database sorts each one by (columns of
// the order_list view, see the order_list_view migration). With none chosen, the list is newest first.
const ORDER_SORTS = {
  id: "sort_id",
  factory_order: "sort_factory_order",
  organization: "sort_organization",
  factory: "sort_factory",
  status: "sort_status",
  ship: "estimated_ship_date",
  pieces: "pieces",
  archived: "archived_at",
} as const;
export type OrderSort = { column: string; descending: boolean };
const ORDER_LIST_PAGE = 100;

// For ilike: the text typed, matched as it is (% and _ aren't wildcards).
const likeText = (text: string) => `%${text.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;

// A list's last order loaded, and its value in the column the list is sorted by.
type ListKey = OrderKey & { sort_value?: string | number | null };
// The orders that come after it on a list sorted by the column: empty values last either way, then newest first.
function listAfter(last: ListKey, column: string | undefined, descending: boolean) {
  if (!column) return after(last);
  const value = last.sort_value;
  if (value === null || value === undefined) return `and(${column}.is.null,or(${after(last)}))`;
  const v = quoted(String(value));
  return `${column}.${descending ? "lt" : "gt"}.${v},${column}.is.null,and(${column}.eq.${v},or(${after(last)}))`;
}

// One order list, searched and sorted by the database and loaded 100 orders at a time (fetchNextPage for more).
// Each next page asks for the orders after the last one loaded, rather than skipping the ones before, so a page
// deep in the list costs no more than the first. The first page also says how many orders match, for "Show more".
// While a new search or sort loads, the list keeps showing the previous one.
// factoryId: only that factory's orders ("" for every order).
export function useOrderList(list: OrderList | "archived-orders", search: string, sort: OrderSort, factoryId = "") {
  const column: string | undefined = ORDER_SORTS[sort.column as keyof typeof ORDER_SORTS];
  return useInfiniteQuery({
    queryKey: keys.orderList(list, search, sort, factoryId),
    initialPageParam: null as ListKey | null,
    placeholderData: keepPreviousData,
    queryFn: async ({ pageParam }): Promise<{ orders: (Order & ListKey)[]; total: number }> => {
      const columns = column ? `${ORDER_LIST_COLUMNS}, sort_value:${column}` : ORDER_LIST_COLUMNS;
      let query = supabase.from("order_list").select(columns, pageParam ? undefined : { count: "exact" });
      // The database takes a single "or" filter, so the list's and the next page's are joined into one.
      query = pageParam ? query.or(`and(or(${orderListFilter(list)}),or(${listAfter(pageParam, column, sort.descending)}))`) : query.or(orderListFilter(list));
      if (search) query = query.ilike("search_text", likeText(search));
      if (factoryId) query = query.eq("factory_id", factoryId);
      if (column) query = query.order(column, { ascending: !sort.descending, nullsFirst: false });
      const { data, count, error } = await query
        .order("created_at", { ascending: false })
        .order("id")
        .limit(ORDER_LIST_PAGE)
        .overrideTypes<(Order & ListKey)[], { merge: false }>();
      if (error) throw new DbError(error);
      return { orders: data, total: count ?? 0 };
    },
    getNextPageParam: (last, pages) => {
      const loaded = pages.reduce((n, page) => n + page.orders.length, 0);
      return last.orders.length === ORDER_LIST_PAGE && loaded < pages[0].total ? (last.orders.at(-1) ?? null) : null;
    },
  });
}

// Which orders a report covers (see reports.ts). A field left out matches every order; null matches the orders
// without one.
export type OrderMatch = {
  organization_id?: string | null;
  factory_id?: string | null;
  order_status?: string;
  added_from?: string; // added at or after this time
  added_before?: string; // added before this time
  order_id_contains?: string; // part of the Margen or factory order ID, in any case
};
// A report's order, with its lines when the report asks for them. It leaves out has_contact_email, which no report
// shows and which the database works out one order at a time (most of a download's time).
export type ReportOrder = Omit<Order, "has_contact_email"> & {
  lines: { size: string; quantity: number; custom_name: string | null; item: { item_code: string; name: string } }[];
  // The saved price, for admins; null when the order hasn't been priced (and always for anyone else).
  price?: { subtotal: number | null; shipping_cost: number | null; currency?: string; discount?: number | null } | null;
};

// A value for .or(), quoted so that commas and brackets in it are taken as they are.
const quoted = (text: string) => `"${text.replace(/[\\"]/g, (c) => `\\${c}`)}"`;

// The filters an orders query needs for a match, whatever it selects.
type OrderFilters<Q> = {
  eq(column: string, value: string): Q;
  is(column: string, value: null): Q;
  gte(column: string, value: string): Q;
  lt(column: string, value: string): Q;
  or(filters: string): Q;
};
// The orders after one, newest first: older ones, then those added at the same moment (e.g. in one import) with a
// later ID.
type OrderKey = { created_at: string; id: string };
const after = (last: OrderKey) =>
  `created_at.lt.${quoted(last.created_at)},and(created_at.eq.${quoted(last.created_at)},id.gt.${last.id})`;

// The filters for a match, and optionally only the orders after one. The database takes a single "or" filter, so
// when both need one they're joined into one.
function matching<Q extends OrderFilters<Q>>(query: Q, match: OrderMatch, afterOrder?: OrderKey): Q {
  let filtered = query;
  for (const column of ["organization_id", "factory_id", "order_status"] as const) {
    const value = match[column];
    if (value === null) filtered = filtered.is(column, null);
    else if (value !== undefined) filtered = filtered.eq(column, value);
  }
  if (match.added_from) filtered = filtered.gte("created_at", match.added_from);
  if (match.added_before) filtered = filtered.lt("created_at", match.added_before);
  const pattern = match.order_id_contains && quoted(likeText(match.order_id_contains));
  const ids = pattern && `margen_order_id.ilike.${pattern},factory_order_id.ilike.${pattern}`;
  const later = afterOrder && after(afterOrder);
  if (ids && later) filtered = filtered.or(`and(or(${ids}),or(${later}))`);
  else if (ids || later) filtered = filtered.or((ids || later) as string);
  return filtered;
}

// How many orders a report covers.
// Asked only once a report's search has run (match is null until then), so opening Reports asks nothing about orders.
export function useReportCount(match: OrderMatch | null) {
  return useQuery({
    enabled: match !== null,
    queryKey: keys.reportCount(match ?? {}),
    queryFn: async (): Promise<number> => {
      const { count, error } = await matching(supabase.from("orders").select("id", { count: "exact", head: true }), match!);
      if (error) throw new DbError(error);
      return count ?? 0;
    },
  });
}

// The orders a report covers, newest first, loaded when it's downloaded, 1,000 at a time (the most the database
// sends at once). Each page asks for the orders after the last one received, rather than skipping the ones before:
// skipping makes the database build every skipped order, so each page would cost more than the last.
const REPORT_PAGE = 1000;
export async function loadReportOrders(match: OrderMatch, withLines: boolean): Promise<ReportOrder[]> {
  const columns = withLines
    ? `${ORDER_REPORT_COLUMNS}, lines:order_items(size, quantity, custom_name, item:items(item_code, name))`
    : `${ORDER_REPORT_COLUMNS}, price:order_prices(subtotal, shipping_cost, currency, discount)`;
  const orders: ReportOrder[] = [];
  for (;;) {
    const page = unwrap(
      await matching(supabase.from("orders").select(columns), match, orders.at(-1))
        .order("created_at", { ascending: false })
        .order("id")
        .limit(REPORT_PAGE)
        .overrideTypes<(Omit<Order, "has_contact_email"> & { lines?: ReportOrder["lines"]; price?: ReportOrder["price"] })[], { merge: false }>(),
    );
    orders.push(...page.map((o) => ({ ...o, lines: o.lines ?? [] })));
    if (page.length < REPORT_PAGE) return orders;
  }
}

// Up to 20 Margen order IDs containing the text, newest first, to suggest while typing one.
// Looked up only once something is typed, so an empty box asks nothing.
export function useOrderIdSuggestions(text: string) {
  return useQuery({
    enabled: text !== "",
    queryKey: keys.orderIdSuggestions(text),
    placeholderData: keepPreviousData,
    queryFn: async (): Promise<string[]> => {
      const query = supabase.from("orders").select("margen_order_id").ilike("margen_order_id", likeText(text));
      return unwrap(await query.order("created_at", { ascending: false }).limit(20)).map((o) => o.margen_order_id);
    },
  });
}

// The orders a task can be about: those not shipped, cancelled or archived yet, newest first.
export type OrderChoice = Pick<Order, "id" | "margen_order_id"> & { factory: { name: string } | null };
export function useOpenOrders() {
  return useQuery({
    queryKey: keys.openOrders,
    queryFn: async (): Promise<OrderChoice[]> =>
      unwrap(
        await supabase
          .from("orders")
          .select("id, margen_order_id, factory:factories(name)")
          .is("archived_at", null)
          .in("order_status", OPEN_ORDER_STATUSES)
          .order("created_at", { ascending: false }),
      ),
  });
}

// A task, with who it's for, the order it's about and its project. Factory users get only their own tasks, and can't
// read admins' profiles: who created it and who it's for are kept on the task (created_by_name, assignee_name).
export type Task = Tables<"tasks"> & {
  labels: { label_id: string }[];
  assignee: { first_name: string | null; last_name: string | null; email: string | null } | null;
  order: { margen_order_id: string } | null;
  project: { name: string } | null;
};

// Bug reports, newest first: every one for admins, their own for everyone else.
export type BugReport = Tables<"bug_reports">;
export function useBugReports() {
  return useQuery({
    queryKey: keys.bugReports,
    queryFn: async (): Promise<BugReport[]> => unwrap(await supabase.from("bug_reports").select("*").order("created_at", { ascending: false })),
  });
}

// The app errors the person who reported a bug ran into in the day before they reported it, and the hour after. Admins only.
export type BugError = Pick<Tables<"app_errors">, "id" | "kind" | "message" | "page" | "count" | "last_seen_at">;
export function useBugErrors(bug: BugReport) {
  return useQuery({
    queryKey: keys.bugErrors(bug.id),
    enabled: Boolean(bug.reported_by),
    queryFn: async (): Promise<BugError[]> => {
      const reported = new Date(bug.created_at).getTime();
      return unwrap(
        await supabase
          .from("app_errors")
          .select("id, kind, message, page, count, last_seen_at")
          .eq("user_id", bug.reported_by!)
          .gte("last_seen_at", new Date(reported - 24 * 60 * 60 * 1000).toISOString())
          .lte("created_at", new Date(reported + 60 * 60 * 1000).toISOString())
          .order("last_seen_at", { ascending: false })
          .limit(20),
      );
    },
  });
}

// Every task this user can see, those due soonest first.
export function useTasks() {
  return useQuery({
    queryKey: keys.tasks,
    queryFn: async (): Promise<Task[]> =>
      unwrap(
        await supabase
          .from("tasks")
          .select("*, assignee:profiles!tasks_assignee_id_fkey(first_name, last_name, email), order:orders(margen_order_id), project:projects(name), labels:task_labels(label_id)")
          .order("due_date", { ascending: true, nullsFirst: false })
          .order("created_at", { ascending: false }),
      ),
  });
}

// The projects this user can see, A to Z, with their Delegate Admins: every project for admins; for Marketing those they
// own, made or are a Delegate Admin of, and those with a task of theirs; for anyone else those with a task of theirs.
// Only the people managing a project read its Delegate Admins (the list is empty for anyone else).
export type Project = Tables<"projects"> & {
  delegates: { user_id: string; user_name: string | null }[];
  labels: { label_id: string }[];
  // The factory whose project it is, for those who can see factories.
  factory: { name: string } | null;
};
export function useProjects() {
  return useQuery({
    queryKey: keys.projects,
    queryFn: async (): Promise<Project[]> =>
      unwrap(await supabase.from("projects").select("*, delegates:project_delegates(user_id, user_name), labels:project_labels(label_id), factory:factories(name)").order("name")),
  });
}

// The people a project's tasks can be given to, and who can own or help manage one: active admin, Marketing, Designer
// and factory users. Only admins and Marketing users get them.
export type ProjectPerson = Database["public"]["Functions"]["project_people"]["Returns"][number];
export function useProjectPeople(enabled = true) {
  return useQuery({
    queryKey: keys.projectPeople,
    enabled,
    queryFn: async (): Promise<ProjectPerson[]> => unwrap(await supabase.rpc("project_people")),
  });
}

// The people who keep free times and meet on Availability: active admin, Marketing, Designer and Dealer users. Only
// they get them.
export type MeetingPerson = { id: string; first_name: string | null; last_name: string | null; email: string; role: string };
export function useMeetingPeople() {
  return useQuery({
    queryKey: [...keys.projectPeople, "meetings"],
    queryFn: async (): Promise<MeetingPerson[]> => unwrap(await supabase.rpc("meeting_people")),
  });
}

// Everyone's free times that overlap from..to (one week of the Availability grid). Only admins can read them.
export type AvailabilityBlock = Pick<Tables<"availability_blocks">, "id" | "user_id" | "starts_at" | "ends_at" | "kind">;
export function useAvailability(from: Date, to: Date) {
  return useQuery({
    queryKey: [...keys.availability, from.toISOString(), to.toISOString()],
    queryFn: async (): Promise<AvailabilityBlock[]> =>
      unwrap(
        await supabase
          .from("availability_blocks")
          .select("id, user_id, starts_at, ends_at, kind")
          .lt("starts_at", to.toISOString())
          .gt("ends_at", from.toISOString())
          .order("starts_at"),
      ),
  });
}

// The signed-in admin's meetings that haven't ended: those they proposed and those proposed to them.
// A meeting that hasn't ended, with everyone invited and their answers. The person who proposed it is proposed_by.
export type Meeting = Tables<"meeting_proposals"> & { people: { user_id: string; answer: string }[] };
export function useMeetings() {
  return useQuery({
    queryKey: keys.meetings,
    queryFn: async (): Promise<Meeting[]> =>
      unwrap(
        await supabase
          .from("meeting_proposals")
          .select("*, people:meeting_people(user_id, answer)")
          .gt("ends_at", new Date().toISOString())
          .order("starts_at"),
      ),
  });
}

// The orders an order page lists, counted.
const orderListCount = (list: OrderList | "archived-orders") => ({
  key: keys.orders,
  count: () => supabase.from("orders").select("id", { count: "exact", head: true }).or(orderListFilter(list)),
});

// The menu items that show how many records their page lists, and how each is counted. Organizations and Contacts
// have none: their totals don't need anyone's attention.
// Each count sits under its page's query key, so whatever refreshes the page refreshes the count.
// The database's access rules apply as usual: everyone counts only what they can see.
type MenuCountSpec = {
  key: readonly string[];
  count: (role: Role, userId: string) => PromiseLike<{ count: number | null; error: PostgrestError | null }>;
};
const MENU_COUNTS: Partial<Record<PageName, MenuCountSpec>> = {
  // The signed-in user's own tasks still to do.
  tasks: {
    key: keys.tasks,
    count: (_, userId) => supabase.from("tasks").select("id", { count: "exact", head: true }).eq("assignee_id", userId).neq("status", "done"),
  },
  // Projects still open (Active or In progress) that the user sees on Projects.
  projects: {
    key: keys.projects,
    count: () => supabase.from("projects").select("id", { count: "exact", head: true }).in("status", ["active", "in_progress"]),
  },
  customs: orderListCount("customs"),
  "production-orders": orderListCount("production-orders"),
  "shipped-orders": orderListCount("shipped-orders"),
  "archived-orders": orderListCount("archived-orders"),
  leads: { key: keys.leads, count: () => supabase.from("leads").select("id", { count: "exact", head: true }) },
  // Reports not fixed or closed yet: every one for admins, their own for everyone else.
  bugs: {
    key: keys.bugReports,
    count: () => supabase.from("bug_reports").select("id", { count: "exact", head: true }).not("status", "in", "(fixed,closed)"),
  },
  // What needs attention: posts to approve for admins, posts sent back for Marketing.
  social: {
    key: keys.social,
    count: (role) =>
      supabase
        .from("social_posts")
        .select("id", { count: "exact", head: true })
        .eq("status", role === "admin" ? "pending" : "changes_requested"),
  },
  // My factory and My organization list the factory's or organization's contacts.
  "my-factory": {
    key: keys.myContacts,
    count: () => supabase.from("factory_contacts").select("contact_id", { count: "exact", head: true }),
  },
  "my-organization": {
    key: keys.myContacts,
    count: () => supabase.from("organization_contacts").select("contact_id", { count: "exact", head: true }),
  },
  athletes: { key: keys.athletes, count: () => supabase.from("athletes").select("id", { count: "exact", head: true }) },
  organizations: { key: keys.organizations, count: () => supabase.from("organizations").select("id", { count: "exact", head: true }) },
  factories: { key: keys.factories, count: () => supabase.from("factories").select("id", { count: "exact", head: true }) },
  users: { key: keys.users, count: () => supabase.from("profiles").select("id", { count: "exact", head: true }) },
};

export const hasMenuCount = (page: PageName) => page in MENU_COUNTS;

// How many records a menu item's page lists. Only the number comes back, not the records.
export function useMenuCount(page: PageName, role: Role, userId: string) {
  const spec = MENU_COUNTS[page];
  return useQuery({
    queryKey: [...(spec?.key ?? []), "menuCount", page],
    enabled: !!spec,
    queryFn: async (): Promise<number> => {
      const { count, error } = await spec!.count(role, userId);
      if (error) throw new DbError(error);
      return count ?? 0;
    },
  });
}

// Written by a database trigger on every order change; newest first, with who made it.
// One order's history, newest first.
export function useOrderHistory(orderId: string) {
  return useQuery({
    queryKey: keys.orderHistory(orderId),
    queryFn: async (): Promise<OrderEvent[]> => {
      // Changes to the order, and the files added or deleted through the app (admins only read those), newest first.
      const [changes, files] = await Promise.all([
        supabase
          .from("order_events")
          .select("id, order_id, action, changes, changed_at, changed_by_name, author:profiles(email)")
          .eq("order_id", orderId)
          .order("changed_at", { ascending: false })
          .then(unwrap),
        supabase
          .from("order_file_events")
          .select("id, order_id, action, part, name, changed_at, changed_by_name")
          .eq("order_id", orderId)
          .then(unwrap),
      ]);
      const fileEvents: OrderEvent[] = files.map((f) => ({
        id: f.id,
        order_id: f.order_id,
        action: `file_${f.action}`,
        changes: { part: { to: f.part }, name: { to: f.name } },
        changed_at: f.changed_at,
        changed_by_name: f.changed_by_name,
        author: null,
      }));
      return [...(changes as unknown as OrderEvent[]), ...fileEvents].sort((a, b) => b.changed_at.localeCompare(a.changed_at));
    },
  });
}

// A call, with the contacts on it (see the calls migration). Admins and Marketing users only.
export type Call = Tables<"calls"> & { contact_ids: string[] };
// Anyone who can be put on a call: every contact, with what they're linked to ("Athlete", clubs, factories).
export type DirectoryContact = Database["public"]["Functions"]["contact_directory"]["Returns"][number];
export type CallLinkOwner = Database["public"]["Functions"]["call_link_owners"]["Returns"][number];

// Every call, newest first.
export function useCalls() {
  return useQuery({
    queryKey: keys.calls,
    queryFn: async (): Promise<Call[]> =>
      unwrap(await supabase.from("calls").select("*, call_contacts(contact_id)").order("scheduled_at", { ascending: false })).map(
        ({ call_contacts, ...c }) => ({ ...c, contact_ids: call_contacts.map((l) => l.contact_id) }),
      ),
  });
}

export function useContactDirectory() {
  return useQuery({
    queryKey: keys.contactDirectory,
    queryFn: async (): Promise<DirectoryContact[]> => unwrap(await supabase.rpc("contact_directory")),
  });
}

// The clubs and factories a contact added from a call can be linked to.
export function useCallLinkOwners() {
  return useQuery({
    queryKey: keys.callLinkOwners,
    queryFn: async (): Promise<CallLinkOwner[]> => unwrap(await supabase.rpc("call_link_owners")),
  });
}

// Every event (race), soonest first.
export function useEvents() {
  return useQuery({
    queryKey: keys.events,
    queryFn: async (): Promise<RaceEvent[]> =>
      unwrap(await supabase.from("events").select("*, going:event_athletes(athlete_id)").order("event_date").order("name")).map(({ going, ...e }) => ({
        ...e,
        attending: going.length,
        athleteIds: going.map((g) => g.athlete_id),
      })),
  });
}

// The athletes going to an event (admins and Marketing users; an athlete sees only themselves).
export function useEventAthletes(eventId: string) {
  return useQuery({
    queryKey: [...keys.eventAthletes, "event", eventId],
    queryFn: async (): Promise<EventAthlete[]> =>
      unwrap(
        await supabase
          .from("event_athletes")
          .select("event_id, athlete_id, athlete:athletes(id, contact:contacts(first_name, last_name, state, country))")
          .eq("event_id", eventId),
      )
        .map(({ athlete, ...g }) => ({ ...g, athlete: athlete && withPerson(athlete) }))
        .sort((a, b) => (a.athlete && b.athlete ? byAthleteName(a.athlete, b.athlete) : 0)),
  });
}

// Everyone going to every event, by name, home flag and small photo only: what athletes see of each other. Nobody else gets any.
export type EventGoing = { event_id: string; athlete_id: string; first_name: string; last_name: string; home: string | null; small_photo_id?: string | null };
export function useEventGoing(enabled: boolean) {
  return useQuery({
    queryKey: [...keys.eventAthletes, "going"],
    enabled,
    queryFn: async (): Promise<EventGoing[]> => unwrap(await supabase.rpc("event_going")),
  });
}

// The events an athlete goes to, soonest first.
export function useAthleteRaces(athleteId: string) {
  return useQuery({
    queryKey: [...keys.eventAthletes, "athlete", athleteId],
    queryFn: async (): Promise<AthleteRace[]> =>
      unwrap(
        await supabase.from("event_athletes").select("event_id, event:events(id, name, event_date, end_date, state, country)").eq("athlete_id", athleteId),
      ).sort((a, b) => (a.event?.event_date ?? "").localeCompare(b.event?.event_date ?? "")),
  });
}

// Every change to an athlete, newest first (admins and Marketing users).
export function useAthleteHistory(athleteId: string) {
  return useQuery({
    queryKey: keys.athleteHistory(athleteId),
    queryFn: async (): Promise<AthleteEvent[]> =>
      unwrap(
        await supabase
          .from("athlete_events")
          .select("id, athlete_id, action, changes, changed_at, changed_by_name, author:profiles(email)")
          .eq("athlete_id", athleteId)
          .order("changed_at", { ascending: false }),
      ) as unknown as AthleteEvent[],
  });
}

// A lead's, task's or bug report's history, newest first.
export function useRecordHistory(column: HistorySubject, id: string) {
  return useQuery({
    queryKey: keys.recordHistory(column, id),
    queryFn: async (): Promise<RecordEvent[]> =>
      unwrap(
        await supabase
          .from("record_events")
          .select("id, action, changes, changed_at, changed_by_name, author:profiles(email)")
          .eq(column, id)
          .order("changed_at", { ascending: false }),
      ) as unknown as RecordEvent[],
  });
}

// An item has one front image; while one is being replaced, the newest.
const newestImage = (images: { id: string; created_at: string }[] | null | undefined) =>
  [...(images ?? [])].sort((a, b) => b.created_at.localeCompare(a.created_at))[0]?.id ?? null;

// Every item in every gender (code), with its item's image: for order lines and uploads.
export function useItems() {
  return useQuery({
    queryKey: keys.items,
    queryFn: async (): Promise<Item[]> => {
      const rows = unwrap(
        await supabase
          .from("items")
          .select(
            "id, item_code, name, gender, catalog_item_id, created_at, price_group_id, order_count:item_order_count, pieces:item_pieces, catalog:catalog_items(id, name, style_id), images:files(id, created_at)",
          )
          .order("name")
          .overrideTypes<(Omit<Item, "image_id"> & { images: { id: string; created_at: string }[] | null })[], { merge: false }>(),
      );
      return rows.map(({ images, ...i }) => ({ ...i, image_id: newestImage(images) }));
    },
  });
}

// The items on the Items page: each with its genders and codes, orders and image, in their styles' order.
export function useCatalog() {
  return useQuery({
    queryKey: keys.catalog,
    queryFn: async (): Promise<CatalogItem[]> => {
      const rows = unwrap(
        await supabase
          .from("catalog_items")
          .select(
            "id, name, style_id, price_group_id, position, created_at, genders:items(id, gender, item_code, images:files(id, created_at)), order_count:catalog_item_order_count, pieces:catalog_item_pieces",
          )
          .order("position")
          .order("name")
          .overrideTypes<
            (Omit<CatalogItem, "genders"> & { genders: { id: string; gender: string; item_code: string; images: { id: string; created_at: string }[] | null }[] })[],
            { merge: false }
          >(),
      );
      return rows.map((c) => ({ ...c, genders: c.genders.map(({ images, ...g }) => ({ ...g, image_id: newestImage(images) })) }));
    },
  });
}

export function useFactories() {
  return useQuery({
    queryKey: keys.factories,
    queryFn: async (): Promise<Factory[]> => {
      const rows = unwrap(
        await supabase
          .from("factories")
          .select(`id, name, country, description, order_document, created_at, recipient_name, recipient_phone, address_line1, address_line2, city, state, postal_code, factory_contacts(is_default, contacts(${LINKED_CONTACT})), order_count:factory_order_count, open_order_count:factory_open_order_count`)
          .order("name")
          .overrideTypes<(Omit<Factory, "contacts"> & { factory_contacts: ContactLinks })[], { merge: false }>(),
      );
      return rows.map(({ factory_contacts: links, ...f }) => ({ ...f, contacts: flattenContacts(links) }));
    },
  });
}

// The contacts of the signed-in factory user's factory, or club user's organization.
// The database only returns their own links.
export function useMyContacts(role: Role) {
  return useQuery({
    queryKey: keys.myContacts,
    queryFn: async (): Promise<MyContact[]> => {
      const contact = `contacts(id, first_name, last_name, email, ${CONTACT_DETAIL_COLUMNS})`;
      const links = (
        role === "factory"
          ? unwrap(await supabase.from("factory_contacts").select(`owner_id:factory_id, is_default, ${contact}`))
          : unwrap(await supabase.from("organization_contacts").select(`owner_id:organization_id, is_default, ${contact}`))
      ) as unknown as { owner_id: string; is_default: boolean; contacts: Omit<MyContact, "is_default" | "owner_id"> | null }[];
      return links
        .filter((l) => l.contacts)
        .map((l) => ({ ...l.contacts!, owner_id: l.owner_id, is_default: l.is_default }))
        .sort(byPerson);
    },
  });
}

const ORDER_LINE_COLUMNS = "id, order_id, item_id, size, quantity, custom_name";

// One order's lines.
export function useOrderLines(orderId: string) {
  return useQuery({
    queryKey: keys.orderLines(orderId),
    queryFn: async (): Promise<OrderLine[]> => unwrap(await supabase.from("order_items").select(ORDER_LINE_COLUMNS).eq("order_id", orderId)),
  });
}

// Newest notes first, with who wrote them. The foreign key is named because notes also
// reach profiles through note_dismissals, which makes a bare "profiles" ambiguous.
const NOTE_COLUMNS =
  "id, contact_id, athlete_id, factory_id, organization_id, order_id, lead_id, task_id, bug_report_id, project_id, social_post_id, body, created_at, created_by, author_name, from_factory, admins_only, author:profiles!notes_created_by_fkey(email), contact:contacts(first_name, last_name), athlete:athletes(contact:contacts(first_name, last_name)), organization:organizations(name), factory:factories(name), order:orders(margen_order_id), lead:leads(first_name, last_name), task:tasks(title, number), bug:bug_reports(title), project:projects(name), social:social_posts(title), mentions:note_mentions(user_id, mentioned_name)";

// A note's athlete comes with their contact, which holds the name.
type NoteRow = Omit<Note, "athlete"> & { athlete: { contact: { first_name: string; last_name: string } | null } | null };
const athleteNamed = ({ athlete, ...note }: NoteRow): Note => ({ ...note, athlete: athlete?.contact ?? null });

// The Dashboard's notes: the newest 50 this user hasn't hidden, and how many that leaves in all. A note's
// dismissals are only this user's own (the access rules show no others), so "none" means they haven't hidden it.
const DASHBOARD_NOTES = 50;
// `notBy` leaves out one person's own notes (everyone but admins, who see every note as before). The access rules
// decide which notes each person can read at all.
export function useDashboardNotes(notBy?: string) {
  return useQuery({
    queryKey: keys.dashboardNotes,
    queryFn: async (): Promise<{ notes: Note[]; total: number }> => {
      let query = supabase
        .from("notes")
        .select(`${NOTE_COLUMNS}, note_dismissals!left(note_id)`, { count: "exact" })
        .is("note_dismissals", null);
      if (notBy) query = query.or(`created_by.is.null,created_by.neq.${notBy}`);
      const { data, count, error } = await query
        .order("created_at", { ascending: false })
        .limit(DASHBOARD_NOTES)
        .overrideTypes<NoteRow[], { merge: false }>();
      if (error) throw new DbError(error);
      return { notes: data.map(athleteNamed), total: count ?? 0 };
    },
  });
}

// The notes the signed-in person is tagged in and hasn't ticked off, newest first, for Mentions on their Dashboard.
export type Mention = { note_id: string; created_at: string; note: Note };
export function useMyMentions(userId: string) {
  return useQuery({
    queryKey: keys.myMentions,
    queryFn: async (): Promise<Mention[]> => {
      const { data, error } = await supabase
        .from("note_mentions")
        .select(`note_id, created_at, note:notes(${NOTE_COLUMNS})`)
        .eq("user_id", userId)
        .is("done_at", null)
        .order("created_at", { ascending: false })
        .limit(30)
        .overrideTypes<{ note_id: string; created_at: string; note: NoteRow | null }[], { merge: false }>();
      if (error) throw new DbError(error);
      return data.flatMap((m) => (m.note ? [{ note_id: m.note_id, created_at: m.created_at, note: athleteNamed(m.note) }] : []));
    },
  });
}

// Who can be tagged with @ on a note about this record (see mentionable_people): admins, and the Marketing and
// Designer users who can read it. Only asked for by those who can tag.
export function useMentionable(column: NoteSubject, id: string, adminsOnly: boolean, enabled: boolean) {
  return useQuery({
    queryKey: keys.mentionable(column, id, adminsOnly),
    enabled,
    staleTime: 5 * 60_000,
    queryFn: async () => unwrap(await supabase.rpc("mentionable_people", { subject: column, subject_id: id, admins_only: adminsOnly })),
  });
}

// The notes about one record, e.g. useNotesAbout("order_id", order.id), newest first.
export function useNotesAbout(column: NoteSubject, id: string) {
  return useQuery({
    queryKey: keys.notesAbout(column, id),
    queryFn: async (): Promise<Note[]> =>
      unwrap(await supabase.from("notes").select(NOTE_COLUMNS).eq(column, id).order("created_at", { ascending: false })).map(athleteNamed),
  });
}

// How many notes are about any of these records, for a delete's confirmation.
export async function countNotes(column: NoteSubject, ids: string[]) {
  const { count, error } = await supabase.from("notes").select("id", { count: "exact", head: true }).in(column, ids);
  if (error) throw new DbError(error);
  return count ?? 0;
}

export type OrderRequestLine = Pick<Tables<"order_request_lines">, "id" | "item_id" | "size" | "quantity" | "custom_name"> & {
  item: { name: string; price_group_id: string | null } | null;
};
export type OrderRequest = Tables<"order_requests"> & { lines: OrderRequestLine[] };

// Order requests sent by clubs from the Order Entry page, newest first, with their lines. Admins only.
export function useOrderRequests() {
  return useQuery({
    queryKey: keys.orderRequests,
    queryFn: async (): Promise<OrderRequest[]> =>
      unwrap(
        await supabase
          .from("order_requests")
          .select("*, lines:order_request_lines(id, item_id, size, quantity, custom_name, item:items(name, price_group_id))")
          .order("created_at", { ascending: false }),
      ),
  });
}

const APP_ERROR_COLUMNS = "id, kind, message, detail, page, user_agent, user_email, user_role, count, created_at, last_seen_at";
export type AppError = Omit<Tables<"app_errors">, "user_id">;

// Errors users hit in the last 90 days, most recent first. Only admins can read them.
export function useAppErrors() {
  return useQuery({
    queryKey: keys.appErrors,
    queryFn: async (): Promise<AppError[]> =>
      unwrap(await supabase.from("app_errors").select(APP_ERROR_COLUMNS).order("last_seen_at", { ascending: false }).limit(200)),
  });
}

export type Email = Tables<"email_outbox"> & {
  order: { id: string; margen_order_id: string } | null;
  request: { id: string; organization_name: string } | null;
  lead: { id: string; first_name: string; last_name: string; organization_name: string | null } | null;
  note: {
    id: string;
    athlete: { id: string; first_name: string; last_name: string } | null;
    order: { id: string; margen_order_id: string } | null;
  } | null;
  task: { id: string; title: string; number: number } | null;
  project: { id: string; name: string } | null;
  bug: { id: string; title: string } | null;
  // Admins see only the meetings they're in, so other meetings show by kind alone.
  meeting: { id: string; title: string } | null;
};

// Admins only: the latest emails in the outbox, with what each one is about.
export function useEmails() {
  return useQuery({
    queryKey: keys.emails,
    queryFn: async (): Promise<Email[]> =>
      unwrap(
        await supabase
          .from("email_outbox")
          .select(
            "*, order:orders(id, margen_order_id), request:order_requests(id, organization_name), lead:leads(id, first_name, last_name, organization_name), note:notes(id, athlete:athletes(id, contact:contacts(first_name, last_name)), order:orders(id, margen_order_id)), task:tasks(id, title, number), project:projects(id, name), bug:bug_reports(id, title), meeting:meeting_proposals(id, title)",
          )
          .order("created_at", { ascending: false })
          .limit(500),
      ).map((e) => ({ ...e, note: e.note && { ...e.note, athlete: e.note.athlete && withPerson(e.note.athlete) } })),
  });
}

export type EmailSettings = Tables<"email_settings">;

// Admins only: how sending behaves on this project (off, test redirect or live).
export function useEmailSettings() {
  return useQuery({
    queryKey: keys.emailSettings,
    queryFn: async (): Promise<EmailSettings | null> => {
      const { data, error } = await supabase.from("email_settings").select("*").maybeSingle();
      if (error) throw new DbError(error);
      return data;
    },
  });
}

// The orders the signed-in user can see, counted by the database (see the my_order_counts migration) so the
// Dashboard doesn't load every order: every order for admins, their own for factories and clubs.
export type OrderCounts = {
  orders: number;
  order_statuses: Record<string, number>;
};
export function useMyOrderCounts() {
  return useQuery({
    queryKey: keys.myOrderCounts,
    queryFn: async () => unwrap(await supabase.rpc("my_order_counts")) as OrderCounts,
  });
}

// One factory's orders, counted the same way (see the factory_order_counts migration), for its page.
export function useFactoryOrderCounts(factoryId: string) {
  return useQuery({
    queryKey: keys.factoryOrderCounts(factoryId),
    queryFn: async () => unwrap(await supabase.rpc("factory_order_counts", { factory: factoryId })) as OrderCounts,
  });
}

// Badge colors admins chose on the Status colors page, read by everyone signed in.
// "order:new" -> "#ffa94d"; a status that isn't listed keeps the app's built-in color.
export type StatusColors = Record<string, string>;
export const statusColorKey = (status: string) => `order:${status}`;

export function useStatusColors() {
  return useQuery({
    queryKey: keys.statusColors,
    queryFn: async (): Promise<StatusColors> => {
      const { data, error } = await supabase.from("status_colors").select("status, background");
      if (error) throw new DbError(error);
      return Object.fromEntries(data.map((c) => [statusColorKey(c.status), c.background]));
    },
    // They rarely change; a badge doesn't need to refetch them on every page.
    staleTime: 5 * 60_000,
  });
}

export type Scrapbook = { body: string; updated_at: string };

// The signed-in user's scrapbook, or null before they first write in it. Nobody else's is visible to them.
export function useScrapbook() {
  return useQuery({
    queryKey: keys.scrapbook,
    queryFn: async (): Promise<Scrapbook | null> => {
      const { data, error } = await supabase.from("scrapbooks").select("body, updated_at").maybeSingle();
      if (error) throw new DbError(error);
      return data;
    },
  });
}

// Every account, with when it last signed in. Sign-in times live in Supabase's auth records;
// the user_last_sign_ins database function returns them to admins only.
export function useUsers({ enabled = true }: { enabled?: boolean } = {}) {
  return useQuery({
    queryKey: keys.users,
    enabled,
    queryFn: async (): Promise<User[]> => {
      const [users, signIns, presence] = await Promise.all([
        supabase.from("profiles").select("id, email, first_name, last_name, muted_email_kinds, role, automation, works_for, factory_id, organization_id, athlete_id, contact_id, created_at, disabled_at").order("email"),
        supabase.rpc("user_last_sign_ins"),
        supabase.from("user_presence").select("user_id, last_seen_at"),
      ]);
      const lastSignIn = new Map(unwrap(signIns).map((s) => [s.id, s.last_sign_in_at]));
      const lastSeen = new Map(unwrap(presence).map((p) => [p.user_id, p.last_seen_at]));
      // Being seen in the app is only noted since 15 December 2026, so a sign-in since counts too.
      const latest = (a: string | null | undefined, b: string | null | undefined) => (!a ? (b ?? null) : !b ? a : a > b ? a : b);
      return unwrap(users).map((u) => ({
        ...u,
        role: u.role as Role,
        last_sign_in_at: lastSignIn.get(u.id) ?? null,
        last_seen_at: latest(lastSeen.get(u.id), lastSignIn.get(u.id)),
      }));
    },
  });
}

// The price table: every style with its tiers, and the extras (see the prices migration). Admins and clubs can read
// it; for anyone else it's empty.
export function usePrices() {
  return useQuery({
    queryKey: keys.prices,
    queryFn: async (): Promise<PriceList> => {
      const [styles, styleTiers, groups, tiers, extras, addons, items] = await Promise.all([
        supabase.from("styles").select("id, name, position, min_quantity, sizes").order("position").order("name").then(unwrap),
        supabase.from("style_tiers").select("id, style_id, min_quantity").order("min_quantity").then(unwrap),
        supabase.from("price_groups").select("id, name, min_quantity, position, style_id, number").order("position").then(unwrap),
        supabase.from("price_tiers").select("id, price_group_id, min_quantity, unit_price, unit_price_hkd, style_tier_id").order("min_quantity").then(unwrap),
        supabase.from("price_extras").select("code, label, unit_price, unit_price_hkd, per_order").order("unit_price").then(unwrap),
        supabase.from("style_addons").select("id, style_id, label, unit_price, unit_price_hkd, charge, position").order("position").order("created_at").then(unwrap),
        supabase.from("catalog_items").select("id, name, style_id, price_group_id, position").order("position").then(unwrap),
      ]);
      return {
        styles,
        styleTiers,
        groups: groups.map((g) => ({ ...g, label: groupLabel(g, styles, items) })),
        tiers,
        extras: extras as PriceList["extras"],
        addons: addons as PriceList["addons"],
        items,
      };
    },
  });
}

// Every style's add-ons by name, without prices, in the Prices page's order: everyone signed in reads them, so
// factories see which add-ons an order has (see the style_addons migration).
export function useAddonNames() {
  return useQuery({
    queryKey: keys.addonNames,
    queryFn: async (): Promise<AddonName[]> => unwrap(await supabase.rpc("addon_names")) as AddonName[],
  });
}

// The latest changes to the prices, styles, extras and items' styles, newest first, with who made them. Admins only.
export const PRICE_HISTORY_LIMIT = 500;
export function usePriceHistory() {
  return useQuery({
    queryKey: keys.priceHistory,
    queryFn: async (): Promise<PriceEvent[]> =>
      unwrap(
        await supabase
          .from("price_events")
          .select("id, kind, subject, action, changes, changed_at, changed_by_name, author:profiles(email)")
          .order("changed_at", { ascending: false })
          .limit(PRICE_HISTORY_LIMIT),
      ) as unknown as PriceEvent[],
  });
}

// An order's saved price and shipping cost (see the order_prices migration): admins and the order's club read it;
// null when it has none yet, and for factories.
export type OrderPrice = Tables<"order_prices">;
export function useOrderPrice(orderId: string) {
  return useQuery({
    queryKey: keys.orderPrice(orderId),
    queryFn: async (): Promise<OrderPrice | null> => unwrap(await supabase.from("order_prices").select("*").eq("order_id", orderId).maybeSingle()),
  });
}

// Every label, A to Z: one shared list for projects and tasks, which everyone signed in sees.
export type Label = Tables<"labels">;
export function useLabels() {
  return useQuery({
    queryKey: keys.labels,
    queryFn: async (): Promise<Label[]> => unwrap(await supabase.from("labels").select("*").order("name")),
  });
}
