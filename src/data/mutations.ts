import { useMutation, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { useNavigate } from "react-router";
import { useNotice } from "../components/Notice";
import type { Database, Json } from "../lib/database.types";
import { isDuplicate, messageOf, supabase, unwrap } from "../lib/supabase";
import { keys } from "./queries";

type TableName = keyof Database["public"]["Tables"];

// Which cached queries a change to each table can affect. Lists embed data from other tables
// (an order shows its organization's and factory's names, an order its history) and counts the database works
// out from them (an order's pieces and contact email, an item's orders, an organization's orders and accounts,
// a factory's orders), so those are refetched too, as are the admin Dashboard's counts. Add a line here when a
// new table, embed or count is added.
const INVALIDATES: Record<TableName, readonly (readonly string[])[]> = {
  organizations: [keys.organizations, keys.contacts, keys.orders, keys.notes],
  // A contact can be an athlete's, whose name and details the athlete pages show.
  contacts: [keys.contacts, keys.organizations, keys.factories, keys.orders, keys.myContacts, keys.notes, keys.athletes, keys.athleteEvents, keys.calls],
  organization_contacts: [keys.organizations, keys.contacts, keys.orders, keys.myContacts, keys.calls],
  factory_contacts: [keys.factories, keys.contacts, keys.myContacts, keys.calls],
  athletes: [keys.athletes, keys.athleteEvents, keys.contacts, keys.notes, keys.emails, keys.calls],
  athlete_events: [keys.athleteEvents],
  // An event's name and date are copied onto the orders for it.
  events: [keys.events, keys.orders, keys.social],
  social_slots: [keys.social, keys.recordEvents, keys.emails],
  social_posts: [keys.social, keys.recordEvents, keys.notes, keys.emails],
  social_reactions: [keys.social],
  // A call's people come from the contact directory, under the calls' key; adding one makes a contact.
  calls: [keys.calls, keys.recordEvents],
  // Pictures in formatted text: their links are kept by lib/pictures.ts, not in a query.
  files: [["bugPictures"]],
  call_contacts: [keys.calls, keys.contacts, keys.organizations, keys.factories],
  event_athletes: [keys.events, keys.athleteEvents],
  leads: [keys.leads, keys.notes, keys.recordEvents],
  orders: [
    keys.orders,
    keys.orderItems,
    keys.orderEvents,
    keys.items,
    keys.organizations,
    keys.factories,
    keys.orderRequests,
    keys.emails,
    keys.tasks,
    keys.projects,
  ],
  order_items: [keys.orderItems, keys.orderEvents, keys.orders, keys.items],
  order_events: [keys.orderEvents],
  order_approvals: [keys.orderEvents],
  order_file_events: [keys.orderEvents],
  items: [keys.items, keys.orderItems, keys.orderRequests, keys.priceHistory],
  price_groups: [keys.prices, keys.items],
  // Styles name the price groups; items give them their labels and are what the order lines' codes belong to.
  styles: [keys.prices, keys.items, keys.priceHistory],
  catalog_items: [keys.items, keys.prices, keys.orderItems, keys.orderRequests, keys.priceHistory],
  price_tiers: [keys.prices],
  style_tiers: [keys.prices],
  price_extras: [keys.prices],
  style_addons: [keys.prices],
  price_events: [keys.priceHistory],
  order_prices: [keys.orderPrices, keys.orderEvents],
  factories: [keys.factories, keys.orders, keys.notes],
  // A note on a bug report can move the report on (waiting for an answer, back in progress).
  notes: [keys.notes, keys.emails, keys.bugReports, keys.recordEvents],
  tasks: [keys.tasks, keys.notes, keys.emails, keys.projects, keys.recordEvents, keys.designs],
  record_events: [keys.recordEvents],
  projects: [keys.projects, keys.tasks, keys.orders, keys.calls, keys.recordEvents, keys.emails],
  project_delegates: [keys.projects, keys.recordEvents, keys.emails],
  availability_blocks: [keys.availability],
  meeting_proposals: [keys.meetings, keys.emails],
  meeting_people: [keys.meetings, keys.emails],
  note_dismissals: [keys.dashboardNotes],
  scrapbooks: [keys.scrapbook],
  order_requests: [keys.orderRequests, keys.emails, keys.leads],
  order_request_lines: [keys.orderRequests],
  profiles: [keys.users, ["profile"], keys.organizations, keys.tasks],
  app_errors: [keys.appErrors],
  bug_reports: [keys.bugReports, keys.notes, keys.emails, keys.recordEvents],
  email_outbox: [keys.emails],
  email_settings: [keys.emailSettings],
  status_colors: [keys.statusColors],
  labels: [keys.labels, keys.projects, keys.tasks],
  design_locations: [keys.designLocations, keys.tasks, keys.designs],
  task_designs: [keys.tasks, keys.designs, keys.recordEvents],
  design_reviews: [keys.designs, keys.tasks, keys.notes, keys.recordEvents, keys.emails],
  design_sends: [keys.designs, keys.recordEvents, keys.orderEvents],
  design_files: [keys.designs, keys.recordEvents],
  project_labels: [keys.projects],
  task_labels: [keys.tasks, keys.designs],
  view_as_sessions: [["view_as_sessions"]],
  // Written by the app every minute, read only by the Users list.
  user_presence: [keys.users],
  user_messages: [keys.userMessages, ["myMessage"]],
  note_mentions: [keys.notes],
};

export const invalidate = (queryClient: QueryClient, table: TableName) =>
  Promise.all(INVALIDATES[table].map((queryKey) => queryClient.invalidateQueries({ queryKey })));

// A write that matched no rows: row level security hid them, or they were already gone.
export class NotChanged extends Error {}

export function expectRows(rows: unknown[], message: string) {
  if (!rows.length) throw new NotChanged(message);
}

// Tables edited through a record's own form, and the menu page each one lives under.
export type RecordTable = "organizations" | "contacts" | "athletes" | "events" | "calls" | "leads" | "orders" | "items" | "catalog_items" | "factories" | "order_requests" | "tasks" | "bug_reports" | "projects";
const ROUTES: Record<RecordTable, string> = {
  organizations: "organizations",
  contacts: "contacts",
  athletes: "athletes",
  events: "events",
  calls: "calls",
  leads: "leads",
  orders: "customs",
  items: "items",
  catalog_items: "items",
  factories: "factories",
  order_requests: "order-requests",
  tasks: "tasks",
  bug_reports: "bugs",
  projects: "projects",
};
export const routeFor = (table: RecordTable) => `/${ROUTES[table]}`;

// The forms build each row from the table's own columns; one loosely typed client keeps a
// single save and delete for every table instead of one near-identical copy per table.
type LooseTable = {
  insert: (row: object) => { select: (columns: string) => { single: () => PromiseLike<SingleResult> } };
  update: (row: object) => {
    eq: (column: string, value: string) => {
      select: (columns: string) => PromiseLike<ManyResult> & { single: () => PromiseLike<SingleResult> };
    };
  };
  delete: () => { eq: (column: string, value: string) => { select: (columns: string) => PromiseLike<ManyResult> } };
};
type SingleResult = Parameters<typeof unwrap<{ id: string }>>[0];
type ManyResult = Parameters<typeof unwrap<{ id: string }[]>>[0];
const table = (name: RecordTable) => supabase.from(name) as unknown as LooseTable;

// Inserts a new row, or updates the existing one when an id is given. Returns the row's id.
export async function saveRow(name: RecordTable, row: object, id?: string) {
  const query = id ? table(name).update(row).eq("id", id).select("id").single() : table(name).insert(row).select("id").single();
  return unwrap(await query).id;
}

export async function deleteRow(name: RecordTable, id: string, label: string) {
  const rows = unwrap(await table(name).delete().eq("id", id).select("id"));
  expectRows(rows, `${label} wasn't deleted. You may not have permission.`);
}

// An athlete as their form saves them: the person (their contact) and the athlete's own fields.
export type AthleteSave = { person: { [key: string]: Json }; profile: { [key: string]: Json } };

// Saves an athlete and their contact together (see the athletes_as_contacts migration), returning the athlete's id.
// An admin can make an existing contact an athlete by giving its id.
export async function saveAthlete({ person, profile }: AthleteSave, id?: string, contactId?: string) {
  return unwrap(await supabase.rpc("save_athlete", { athlete_id: id ?? (null as unknown as string), person, profile, contact_id: contactId }));
}

// Saves a record from its form, then opens its page with "Added …" or "Saved …". write saves it some other way
// than one insert or update of the table's row (athletes, saved with their contact).
// goTo: where to go once saved, given the saved record's id; its page by default.
export function useSaveRecord(name: RecordTable, write?: (row: object, id?: string) => Promise<string>, goTo?: (savedId: string) => string) {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const { notify } = useNotice();
  return useMutation({
    // after: anything else to save once the row is (e.g. a new task's labels), given its id. When part of that fails but
    // the row is still saved, it returns what went wrong, which is shown in place of the usual "Added …".
    mutationFn: async ({ row, id, after }: { row: object; id?: string; label: string; after?: (savedId: string) => Promise<string | void> }) => {
      const savedId = await (write ? write(row, id) : saveRow(name, row, id));
      const problem = await after?.(savedId);
      return { savedId, problem };
    },
    onSuccess: async ({ savedId, problem }, { id, label }) => {
      await invalidate(queryClient, name);
      const done = id ? `Saved ${label}.` : `Added ${label}.`;
      notify(problem ? "error" : "success", problem ? `${done} ${problem}` : done, { keep: true });
      navigate(goTo ? goTo(savedId) : `${routeFor(name)}/${savedId}`);
    },
    onError: (error, { label }) =>
      notify(
        "error",
        isDuplicate(error)
          ? `Couldn't save ${label}: ${name === "organizations" ? "another organization already has that name" : name === "projects" ? "another project already has that name" : "that ID is already used by another record"}.`
          : `Couldn't save ${label}: ${messageOf(error)}`,
      ),
  });
}

// Deletes a record after the caller has confirmed, then goes back to its list.
export function useDeleteRecord(name: RecordTable) {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const { notify } = useNotice();
  return useMutation({
    mutationFn: ({ id, label }: { id: string; label: string }) => deleteRow(name, id, label),
    onSuccess: async (_, { label }) => {
      notify("success", `Deleted ${label}.`, { keep: true });
      navigate(routeFor(name));
      await invalidate(queryClient, name);
    },
    onError: (error, { label }) =>
      notify("error", error instanceof NotChanged ? error.message : `Couldn't delete ${label}: ${messageOf(error)}`),
  });
}

// Deletes the records ticked in a list, one after the other, carrying on past a failure; then says what was
// deleted, or every one that wasn't. The list is refetched either way, as some may have gone.
export function useDeleteRecords(name: RecordTable, nouns: string) {
  const queryClient = useQueryClient();
  const { notify } = useNotice();
  return useMutation({
    mutationFn: async (records: { id: string; label: string }[]) => {
      const failed: string[] = [];
      for (const r of records) {
        await deleteRow(name, r.id, r.label).catch((error: unknown) =>
          failed.push(error instanceof NotChanged ? error.message : `${r.label}: ${messageOf(error)}`),
        );
      }
      if (failed.length) throw new NotChanged(`Some ${nouns} weren't deleted. ${failed.join(" ")}`);
    },
    onSuccess: (_, records) => notify("success", `Deleted ${records.length === 1 ? records[0].label : `${records.length} ${nouns}`}.`),
    onError: (error) => notify("error", messageOf(error)),
    onSettled: () => invalidate(queryClient, name),
  });
}

// A smaller change made in place (a status, a link, a quantity). After it succeeds the affected
// data is refetched and success() is shown; null clears any notice, undefined leaves it.
export function useDbAction<V>({
  tables,
  run,
  success,
  failure,
  onError,
}: {
  tables: TableName[];
  run: (variables: V) => Promise<unknown>;
  success?: (variables: V) => string | null | undefined;
  failure: (variables: V) => string;
  // Also run when it fails, e.g. to undo what a form showed ahead of the save.
  onError?: (variables: V) => void;
}) {
  const queryClient = useQueryClient();
  const { notify, clear } = useNotice();
  return useMutation({
    mutationFn: run,
    onSuccess: async (_, variables) => {
      await Promise.all(tables.map((t) => invalidate(queryClient, t)));
      const text = success?.(variables);
      if (text) notify("success", text);
      else if (text === null) clear();
    },
    onError: (error, variables) => {
      onError?.(variables);
      notify("error", error instanceof NotChanged ? error.message : `${failure(variables)}: ${messageOf(error)}`);
    },
  });
}
