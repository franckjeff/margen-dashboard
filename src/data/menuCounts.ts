import type { PostgrestError } from "@supabase/supabase-js";
import { useQuery } from "@tanstack/react-query";
import type { OrderList, PageName, Role } from "../lib/constants";
import { DbError, supabase } from "../lib/supabase";
import { keys } from "./keys";
import { orderListFilter } from "./shared";

// The counts beside the menu's items.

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
export function useMenuCount(page: PageName, role: Role, userId: string, enabled = true) {
  const spec = MENU_COUNTS[page];
  return useQuery({
    queryKey: [...(spec?.key ?? []), "menuCount", page],
    enabled: !!spec && enabled,
    queryFn: async (): Promise<number> => {
      const { count, error } = await spec!.count(role, userId);
      if (error) throw new DbError(error);
      return count ?? 0;
    },
  });
}
