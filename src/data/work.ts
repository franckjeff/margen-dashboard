import { useQuery } from "@tanstack/react-query";
import type { Database, Tables } from "../lib/database.types";
import { supabase, unwrap } from "../lib/supabase";
import { keys } from "./keys";
import { allRows } from "./shared";

// Tasks, projects, labels, calls, availability and meetings.

// A task, with who it's for, the order it's about and its project. Factory users get only their own tasks, and can't
// read admins' profiles: who created it and who it's for are kept on the task (created_by_name, assignee_name).
export type Task = Tables<"tasks"> & {
  labels: { label_id: string }[];
  assignee: { first_name: string | null; last_name: string | null; email: string | null } | null;
  order: { margen_order_id: string } | null;
  project: { name: string } | null;
  // Only on tasks with the Design label, for those who see its design: its Designer, folder and where its review stands.
  design?: TaskDesign | null;
};
export type TaskDesign = Pick<Tables<"task_designs">, "designer_id" | "designer_name" | "location_id" | "folder_id" | "path" | "state" | "reviewer_id" | "reviewer_name">;

// Every task this user can see, those due soonest first.
export function useTasks(enabled = true) {
  return useQuery({
    enabled,
    queryKey: keys.tasks,
    queryFn: async (): Promise<Task[]> =>
      allRows((from, to) =>
        supabase
          .from("tasks")
          .select("*, assignee:profiles!tasks_assignee_id_fkey(first_name, last_name, email), order:orders(margen_order_id), project:projects(name), labels:task_labels(label_id), design:task_designs(designer_id, designer_name, location_id, folder_id, path, state, reviewer_id, reviewer_name)")
          .order("due_date", { ascending: true, nullsFirst: false })
          .order("created_at", { ascending: false })
          .order("id")
          .range(from, to),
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
      allRows((from, to) =>
        supabase
          .from("projects")
          .select("*, delegates:project_delegates(user_id, user_name), labels:project_labels(label_id), factory:factories(name)")
          .order("name")
          .order("id")
          .range(from, to),
      ),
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

export function useMeetingPeople(enabled = true) {
  return useQuery({
    enabled,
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

export function useMeetings(enabled = true) {
  return useQuery({
    enabled,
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
      (await allRows((from, to) => supabase.from("calls").select("*, call_contacts(contact_id)").order("scheduled_at", { ascending: false }).order("id").range(from, to))).map(
        ({ call_contacts, ...c }) => ({ ...c, contact_ids: call_contacts.map((l) => l.contact_id) }),
      ),
  });
}

export function useContactDirectory() {
  return useQuery({
    queryKey: keys.contactDirectory,
    queryFn: async (): Promise<DirectoryContact[]> => allRows((from, to) => supabase.rpc("contact_directory").order("id").range(from, to)),
  });
}

// The clubs and factories a contact added from a call can be linked to.
export function useCallLinkOwners() {
  return useQuery({
    queryKey: keys.callLinkOwners,
    queryFn: async (): Promise<CallLinkOwner[]> => unwrap(await supabase.rpc("call_link_owners")),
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
