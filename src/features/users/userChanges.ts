import { expectRows, useDbAction } from "../../data/mutations";
import { type User, useAthletes, useContacts, useFactories, useOrganizations } from "../../data/queries";
import { fullName } from "../../lib/format";
import { ACCESS_LEVEL_LABELS, type AccessLevel, fromAccessLevel, roleLink } from "../../lib/roles";
import { supabase, unwrap } from "../../lib/supabase";
import { userName } from "./userSort";

export type NameField = "first_name" | "last_name";
// Kept short: shown next to the user's email on the Users page.
export const NAME_LABELS: Record<NameField, string> = { first_name: "First name", last_name: "Last name" };

const notChanged = (user: User) => `${user.email} wasn't changed. You may not have permission.`;

// Which accounts can be linked to an athlete: Athlete accounts must be, and a Marketing user who also races may be.
export const linksToAthlete = (u: Pick<User, "role" | "automation">) => roleLink(u.role) === "athlete" || (u.role === "marketing" && !u.automation);
// The account an athlete signs in with, if any.
export const accountOfAthlete = (users: User[] | undefined, athleteId: string) => users?.find((u) => linksToAthlete(u) && u.athlete_id === athleteId);

export type UserChanges = ReturnType<typeof useUserChanges>;

// Everything the Users list changes on an account (access level, name, and what it's linked to), each saved as soon as
// it's picked, and the names of what accounts are linked to.
export function useUserChanges(users: User[] | undefined) {
  const contacts = useContacts();
  const factories = useFactories();
  const organizations = useOrganizations();
  const athletes = useAthletes();

  const setRole = useDbAction({
    tables: ["profiles"],
    // The role and its automation mark change together: Admin Automation is the admin role, marked.
    run: async ({ user, level }: { user: User; level: AccessLevel }) =>
      expectRows(unwrap(await supabase.from("profiles").update(fromAccessLevel(level)).eq("id", user.id).select("id")), notChanged(user)),
    success: ({ user, level }) => `${user.email} is now ${ACCESS_LEVEL_LABELS[level]}.`,
    failure: ({ user }) => `Couldn't change ${user.email}`,
  });

  // Every user has a first and last name; the first name is how the Dashboard greets them.
  const setName = useDbAction({
    tables: ["profiles"],
    run: async ({ user, field, value }: { user: User; field: NameField; value: string }) =>
      expectRows(unwrap(await supabase.from("profiles").update(field === "first_name" ? { first_name: value } : { last_name: value }).eq("id", user.id).select("id")), notChanged(user)),
    success: ({ user, field, value }) => `${user.email}'s ${NAME_LABELS[field].toLowerCase()} is now ${value}.`,
    failure: ({ user }) => `Couldn't change ${user.email}`,
  });

  // A factory account sees only the orders of the factory it's linked to.
  const setFactory = useDbAction({
    tables: ["profiles"],
    run: async ({ user, factory_id }: { user: User; factory_id: string | null }) =>
      expectRows(unwrap(await supabase.from("profiles").update({ factory_id }).eq("id", user.id).select("id")), notChanged(user)),
    success: ({ user, factory_id }) =>
      factory_id
        ? `${user.email} now sees ${factoryName(factory_id)}'s orders.`
        : `${user.email} isn't linked to a factory any more, so they see no orders.`,
    failure: ({ user }) => `Couldn't change ${user.email}`,
  });
  const factoryName = (id: string | null) => factories.data?.find((f) => f.id === id)?.name ?? "";

  // A club account sees only the orders of the organization it's linked to, read only.
  const setOrganization = useDbAction({
    tables: ["profiles"],
    run: async ({ user, organization_id }: { user: User; organization_id: string | null }) =>
      expectRows(unwrap(await supabase.from("profiles").update({ organization_id }).eq("id", user.id).select("id")), notChanged(user)),
    success: ({ user, organization_id }) =>
      organization_id
        ? `${user.email} now sees ${organizationName(organization_id)}'s orders.`
        : `${user.email} isn't linked to an organization any more, so they see no orders.`,
    failure: ({ user }) => `Couldn't change ${user.email}`,
  });
  const organizationName = (id: string | null) => organizations.data?.find((o) => o.id === id)?.name ?? "";
  // A club user's other organizations: the ones their person is with, besides the one set on the account.
  const alsoOrganizations = (u: User) =>
    u.role === "club" && u.contact_id
      ? (organizations.data ?? []).filter((o) => o.id !== u.organization_id && o.contacts.some((c) => c.id === u.contact_id)).map((o) => o.name)
      : [];

  // An athlete account sees and edits only the athlete page it's linked to. A Marketing account linked to one gets that
  // page as its own, on top of everything Marketing sees.
  const setAthlete = useDbAction({
    tables: ["profiles"],
    run: async ({ user, athlete_id }: { user: User; athlete_id: string | null }) =>
      expectRows(unwrap(await supabase.from("profiles").update({ athlete_id }).eq("id", user.id).select("id")), notChanged(user)),
    success: ({ user, athlete_id }) =>
      athlete_id
        ? user.role === "marketing"
          ? `${user.email} now also has ${athleteName(athlete_id)}'s athlete page, and keeps Marketing access.`
          : `${user.email} now sees ${athleteName(athlete_id)}'s athlete page.`
        : user.role === "marketing"
          ? `${user.email} isn't linked to an athlete any more. They still have Marketing access.`
          : `${user.email} isn't linked to an athlete any more, so they see no athlete page.`,
    failure: ({ user }) => `Couldn't change ${user.email}`,
  });
  // An automation account works for a real account, and shares its Scrapbook.
  const setWorksFor = useDbAction({
    tables: ["profiles", "scrapbooks"],
    run: async ({ user, works_for }: { user: User; works_for: string | null }) =>
      expectRows(unwrap(await supabase.from("profiles").update({ works_for }).eq("id", user.id).select("id")), notChanged(user)),
    success: ({ user, works_for }) =>
      works_for
        ? `${user.email} now works for ${userLabel(works_for)} and shares their Scrapbook.`
        : `${user.email} doesn't work for anyone any more, so it has its own Scrapbook.`,
    failure: ({ user }) => `Couldn't change ${user.email}`,
  });
  const userLabel = (id: string) => {
    const person = users?.find((p) => p.id === id);
    return person ? userName(person) : "";
  };
  const athleteName = (id: string | null) => {
    const athlete = athletes.data?.find((a) => a.id === id);
    return athlete ? fullName(athlete) : "";
  };

  // The person (contact) an account is, by name, when it's linked to one.
  const personOf = (u: User) => {
    const c = u.contact_id ? contacts.data?.find((x) => x.id === u.contact_id) : undefined;
    return c ? fullName(c) : null;
  };
  // The factory, organization or athlete the account is linked to, for the roles that have one.
  const linkedName = (u: User) =>
    roleLink(u.role) === "factory"
      ? factoryName(u.factory_id)
      : roleLink(u.role) === "organization"
        ? [organizationName(u.organization_id), ...alsoOrganizations(u)].join(" ")
        : linksToAthlete(u)
          ? athleteName(u.athlete_id)
          : "";

  return { factories, organizations, athletes, setRole, setName, setFactory, setOrganization, setAthlete, setWorksFor, alsoOrganizations, personOf, linkedName };
}
