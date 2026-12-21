import type { Role } from "../lib/roles";
import { supabase } from "../lib/supabase";

// Accounts are created by the create-user function on Supabase's servers (supabase/functions/create-user),
// because that needs the project's secret key. It refuses anyone who isn't an admin. contact_id: the person the
// account is, when they're already a contact; without it the function links the one fitting contact with the email.
export type NewUser = {
  email: string;
  first_name: string;
  last_name: string;
  role: Role;
  // Admin Automation or Marketing Automation: an Admin or Marketing account for an automation.
  automation?: boolean;
  factory_id: string | null;
  organization_id: string | null;
  athlete_id: string | null;
  password: string;
  contact_id?: string | null;
};

// What the function says it did. not_sent: why the welcome email didn't go. password: the made-up temporary
// password, given only when the email didn't go and the admin didn't type one, so they can pass it on.
export type Created = { email: string; emailed: boolean; not_sent?: string; password?: string };

export async function createUser(user: NewUser): Promise<Created> {
  const { data, error } = await supabase.functions.invoke("create-user", { body: user });
  if (!error) return data as Created;
  // The function explains what went wrong in its reply, e.g. that the email already has an account.
  const reply = await (error.context as Response | undefined)?.json?.().catch(() => null);
  throw new Error(reply?.error ?? error.message);
}

// Disabling, enabling and deleting accounts needs the secret key too, so the manage-user function does it
// (supabase/functions/manage-user). It refuses anyone who isn't an admin, and never works on Admin accounts.
export type AccountAction = "disable" | "enable" | "delete";
export async function manageUser({ user, action }: { user: { id: string }; action: AccountAction }) {
  const { error } = await supabase.functions.invoke("manage-user", { body: { user_id: user.id, action } });
  if (!error) return;
  const reply = await (error.context as Response | undefined)?.json?.().catch(() => null);
  throw new Error(reply?.error ?? error.message);
}
