import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { Link } from "react-router";
import { useSignedIn } from "../../auth/AuthProvider";
import { Dialog } from "../../components/Dialog";
import { SearchBox, useSearch } from "../../components/ListPage";
import { useNotice } from "../../components/Notice";
import { Count, Dash, EmailInput, OrDash, Optional, loadingState, Needed } from "../../components/ui";
import { createUser, manageUser, type AccountAction, type Created } from "../../data/createUser";
import { expectRows, invalidate, useDbAction } from "../../data/mutations";
import { keys, useAthletes, useContacts, useFactories, useOrganizations, useUsers, type User } from "../../data/queries";
import { ACCESS_LEVEL_LABELS, ALL_ACCESS_LEVELS, ROLE_LABELS, accessLevelOf, fromAccessLevel, roleLink, type AccessLevel, type Role } from "../../lib/roles";
import { formatDate, formatDateTime, fullName } from "../../lib/format";
import { formValues } from "../../lib/forms";
import { supabase, unwrap } from "../../lib/supabase";
import { useUiState } from "../../lib/uiState";
import { useConfirm } from "../../components/Confirm";
import { openViewAs } from "../../lib/viewAs";
import { PRESENCE_EVERY_MS, isOnline, timeAgo } from "../../lib/presence";
import { MessageDialog, MessageStatus, useUserMessages, type UserMessage } from "./userMessages";

type NameField = "first_name" | "last_name";
// Kept short: shown next to the user's email on the Users page.
const NAME_LABELS: Record<NameField, string> = { first_name: "First name", last_name: "Last name" };

const notChanged = (user: User) => `${user.email} wasn't changed. You may not have permission.`;
const MIN_PASSWORD = 8;

// How the Users table is ordered: click a column name to sort by it, click again to reverse it.
// Kept while moving between pages, like the access level filter.
type SortColumn = "email" | "last_seen_at" | "last_sign_in_at";
type UserSort = { column: SortColumn; descending: boolean };
const BY_EMAIL: UserSort = { column: "email", descending: false };
// Dates start newest first; the email starts A to Z.
const nextSort = (sort: UserSort, column: SortColumn): UserSort =>
  sort.column === column ? { column, descending: !sort.descending } : { column, descending: column !== "email" };

// The signed-in user comes first, then the rest in the chosen order (by email when equal). Users who never
// signed in come last either way.
// A user's name, or their email when they have none.
const userName = (u: User) => `${u.first_name ?? ""} ${u.last_name ?? ""}`.trim() || (u.email ?? "");

function sortUsers(users: User[], { column, descending }: UserSort, me: string): User[] {
  const byEmail = (a: User, b: User) => (a.email ?? "").localeCompare(b.email ?? "");
  const compare = (a: User, b: User) => {
    const x = a[column];
    const y = b[column];
    if (x === y) return byEmail(a, b);
    if (!x) return 1;
    if (!y) return -1;
    return (descending ? -1 : 1) * x.localeCompare(y) || byEmail(a, b);
  };
  return [...users].sort((a, b) => Number(b.id === me) - Number(a.id === me) || compare(a, b));
}

// A column name that sorts the table when clicked, with an arrow showing the current order.
function SortHeader({ label, column, sort, onSort, className }: { label: string; column: SortColumn; sort: UserSort; onSort: (s: UserSort) => void; className?: string }) {
  const active = sort.column === column;
  return (
    <th className={className} aria-sort={active ? (sort.descending ? "descending" : "ascending") : "none"}>
      <button type="button" className="sort-button" onClick={() => onSort(nextSort(sort, column))}>
        {label}
        <span className="sort-arrow" aria-hidden="true">
          {active ? (sort.descending ? "▼" : "▲") : "↕"}
        </span>
      </button>
    </th>
  );
}


// Runs one action on each selected account in turn. Carries on past a failure, then reports every one that failed.
async function manageUsers({ users, action }: { users: User[]; action: AccountAction }) {
  const failed: string[] = [];
  for (const user of users) {
    await manageUser({ user, action }).catch((error: unknown) => failed.push(`${user.email}: ${error instanceof Error ? error.message : String(error)}`));
  }
  if (failed.length) throw new Error(failed.join("; "));
}

const ACTION_VERB: Record<AccountAction, string> = { disable: "disabled", enable: "enabled again", delete: "deleted" };
const who = (users: User[]) => (users.length === 1 ? (users[0].email ?? "1 user") : `${users.length} users`);
const listOf = (users: User[]) => users.map((u) => `  ${u.email}`).join("\n");

// Every account but an Admin's can be disabled or deleted, and never your own.
const canManage = (u: User, me: string) => u.id !== me && u.role !== "admin";

function AddUserForm({ onDone }: { onDone: () => void }) {
  const factories = useFactories();
  const organizations = useOrganizations();
  const athletes = useAthletes();
  const { notify } = useNotice();
  const [level, setLevel] = useState<AccessLevel>("club");
  const { role, automation } = fromAccessLevel(level);
  const add = useDbAction({
    tables: ["profiles"],
    run: createUser,
    // Said once the function answers: whether the welcome email went.
    success: () => null,
    failure: ({ email }) => `Couldn't add ${email}`,
  });
  return (
    <Dialog title="Add user" onClose={onDone}>
      <form
        className="stack"
        onSubmit={(event) => {
          const v = formValues(event);
          add.mutate(
            {
              email: v.email,
              first_name: v.first_name,
              last_name: v.last_name,
              role,
              automation,
              factory_id: roleLink(role) === "factory" ? v.factory_id || null : null,
              organization_id: roleLink(role) === "organization" ? v.organization_id || null : null,
              athlete_id: roleLink(role) === "athlete" ? v.athlete_id || null : null,
              password: v.password,
            },
            {
              onSuccess: (result) => {
                const created = result as Created;
                if (created.emailed) {
                  notify("success", `Added ${created.email} and emailed them a welcome with their temporary password. They choose their own when they first sign in.`);
                } else {
                  const password = created.password ? ` Their temporary password is ${created.password}` : " Give them the temporary password you set";
                  notify("error", `Added ${created.email}, but the welcome email wasn't sent: ${created.not_sent}.${password}; they choose their own when they first sign in.`);
                }
                onDone();
              },
            },
          );
        }}
      >
        <div className="field-row">
          <label>
            <Needed>First name</Needed>
            <input name="first_name" required autoFocus maxLength={100} autoComplete="off" />
          </label>
          <label>
            <Needed>Last name</Needed>
            <input name="last_name" required maxLength={100} autoComplete="off" />
          </label>
        </div>
        <label>
          <Needed>Email</Needed>
          <EmailInput name="email" required autoComplete="off" />
        </label>
        <div className="field-row">
          <label>
            Access level
            <select name="role" value={level} onChange={(e) => setLevel(e.target.value as AccessLevel)}>
              {ALL_ACCESS_LEVELS.map((value) => (
                <option key={value} value={value}>
                  {ACCESS_LEVEL_LABELS[value]}
                </option>
              ))}
            </select>
          </label>
          {roleLink(role) === "organization" && (
            <label>
              Organization
              {/* Required: a Club account is always added with its organization. */}
              <select name="organization_id" defaultValue="" required>
                <option value="" disabled>
                  Choose an organization
                </option>
                {organizations.data?.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.name}
                  </option>
                ))}
              </select>
            </label>
          )}
          {roleLink(role) === "athlete" && (
            <label>
              Athlete
              {/* Required: an Athlete account is always added with its athlete. */}
              <select name="athlete_id" defaultValue="" required>
                <option value="" disabled>
                  Choose an athlete
                </option>
                {athletes.data?.map((a) => (
                  <option key={a.id} value={a.id}>
                    {fullName(a)}
                  </option>
                ))}
              </select>
            </label>
          )}
          {roleLink(role) === "factory" && (
            <label>
              Factory
              {/* Required: a Factory account is always added with its factory. */}
              <select name="factory_id" defaultValue="" required>
                <option value="" disabled>
                  Choose a factory
                </option>
                {factories.data?.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.name}
                  </option>
                ))}
              </select>
            </label>
          )}
        </div>
        <label>
          <Optional>Temporary password</Optional>
          <input type="text" name="password" minLength={MIN_PASSWORD} autoComplete="new-password" />
        </label>
        <p className="muted small">
          Leave it empty to have one made up. A welcome email gives them their sign-in email and this temporary password, and
          they choose their own password when they first sign in.
        </p>
        {/* Shown here too: the page's own message sits behind the window. */}
        <div className="form-actions">
          <button type="submit" className="primary" disabled={add.isPending}>
            {add.isPending ? "Adding…" : "Add user"}
          </button>
          <button type="button" onClick={onDone}>
            Cancel
          </button>
        </div>
      </form>
    </Dialog>
  );
}

export function UsersPage() {
  const ask = useConfirm();
  const users = useUsers();
  // Who's online changes by the minute: look again every minute while the list is open.
  const queryClient = useQueryClient();
  useEffect(() => {
    const timer = window.setInterval(() => void queryClient.invalidateQueries({ queryKey: keys.users }), PRESENCE_EVERY_MS);
    return () => window.clearInterval(timer);
  }, [queryClient]);
  const contacts = useContacts();
  const factories = useFactories();
  const organizations = useOrganizations();
  const athletes = useAthletes();
  const { userId } = useSignedIn();
  const { notify } = useNotice();
  const { query, setQuery, matches } = useSearch();
  const [failedSaves, setFailedSaves] = useState(0);
  const [adding, setAdding] = useState(false);
  // "" shows every access level.
  const [roleFilter, setRoleFilter] = useUiState<AccessLevel | "">("usersRole", "");
  const [sort, setSort] = useUiState<UserSort>("usersSortBy", BY_EMAIL);
  // Your own account is always first; the rest follow the chosen order.
  const all = sortUsers(users.data ?? [], sort, userId);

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

  // An athlete account sees and edits only the athlete page it's linked to.
  const setAthlete = useDbAction({
    tables: ["profiles"],
    run: async ({ user, athlete_id }: { user: User; athlete_id: string | null }) =>
      expectRows(unwrap(await supabase.from("profiles").update({ athlete_id }).eq("id", user.id).select("id")), notChanged(user)),
    success: ({ user, athlete_id }) =>
      athlete_id
        ? `${user.email} now sees ${athleteName(athlete_id)}'s athlete page.`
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
    const person = users.data?.find((p) => p.id === id);
    return person ? userName(person) : "";
  };
  const athleteName = (id: string | null) => {
    const athlete = athletes.data?.find((a) => a.id === id);
    return athlete ? fullName(athlete) : "";
  };

  // Accounts other than admins' ticked in the table, for Disable, Enable and Delete beside Add.
  const [selectedIds, setSelectedIds] = useState<ReadonlySet<string>>(new Set());
  const messages = useUserMessages();
  const [messaging, setMessaging] = useState<{ people: { id: string; name: string }[]; current?: UserMessage } | null>(null);
  const personName = (u: User) => [u.first_name, u.last_name].filter(Boolean).join(" ") || u.email || "this user";
  const manage = useDbAction({
    tables: ["profiles"],
    run: manageUsers,
    success: ({ users, action }) =>
      action === "disable" ? `${who(users)} disabled: they can't sign in and see nothing.` : `${who(users)} ${ACTION_VERB[action]}.`,
    failure: ({ action }) => `Some users weren't ${ACTION_VERB[action]}`,
  });
  const runOn = (users: User[], action: AccountAction) =>
    manage.mutate(
      { users, action },
      {
        // Some may have changed even when others failed.
        onError: () => invalidate(queryClient, "profiles"),
        onSettled: () => setSelectedIds(new Set()),
      },
    );
  const selected = all.filter((u) => selectedIds.has(u.id) && canManage(u, userId));
  const toDisable = selected.filter((u) => !u.disabled_at);
  const toEnable = selected.filter((u) => u.disabled_at);
  const confirmDisable = async () => {
    if (await ask(`Disable ${who(toDisable)}?\n\n${listOf(toDisable)}\n\nThey won't be able to sign in, and lose access to everything straight away. Their accounts, links and history are kept, and you can enable them again later.`))
      runOn(toDisable, "disable");
  };
  const confirmDelete = async () => {
    if (await ask(`Delete ${who(selected)} for good?\n\n${listOf(selected)}\n\nThis can't be undone. Their notes and order history stay, with their name. To stop them signing in for now, disable the accounts instead.`))
      runOn(selected, "delete");
  };
  const toggle = (u: User, on: boolean) =>
    setSelectedIds((ids) => {
      const next = new Set(ids);
      if (on) next.add(u.id);
      else next.delete(u.id);
      return next;
    });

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
        : roleLink(u.role) === "athlete"
          ? athleteName(u.athlete_id)
          : "";
  const searchText = (u: User) => `${u.email} ${u.first_name ?? ""} ${u.last_name ?? ""} ${ACCESS_LEVEL_LABELS[accessLevelOf(u)]} ${linkedName(u)}`.toLowerCase();
  const visible = all.filter((u) => (!roleFilter || accessLevelOf(u) === roleFilter) && matches(searchText(u)));
  const countOf = (level: AccessLevel) => all.filter((u) => accessLevelOf(u) === level).length;
  // The header checkbox ticks every account but admins' that the filter and search show.
  const selectable = visible.filter((u) => canManage(u, userId));
  const allTicked = selectable.length > 0 && selectable.every((u) => selectedIds.has(u.id));
  const someTicked = selectable.some((u) => selectedIds.has(u.id));
  const nothing = selected.length === 0;

  return (
    <>
      <div className="page-head">
        <h1>
          Users <Count n={all.length} />
        </h1>
        <select className="filter" aria-label="Filter by access level" value={roleFilter} onChange={(e) => setRoleFilter(e.target.value as AccessLevel | "")}>
          <option value="">All access levels</option>
          {ALL_ACCESS_LEVELS.map((value) => (
            <option key={value} value={value}>
              {ACCESS_LEVEL_LABELS[value]} ({countOf(value)})
            </option>
          ))}
        </select>
        <SearchBox value={query} onChange={setQuery} placeholder="Search users" />
        <div className="user-actions" role="group" aria-label="Selected users">
          {!nothing && <span className="muted small">{selected.length} selected</span>}
          <button type="button" disabled={manage.isPending || toDisable.length === 0} onClick={confirmDisable}>
            Disable
          </button>
          <button type="button" disabled={manage.isPending || toEnable.length === 0} onClick={() => runOn(toEnable, "enable")}>
            Enable
          </button>
          <button type="button" className="danger" disabled={manage.isPending || nothing} onClick={confirmDelete}>
            Delete
          </button>
          <button type="button" disabled={nothing} onClick={() => setMessaging({ people: selected.map((u) => ({ id: u.id, name: personName(u) })) })}>
            Message
          </button>
        </div>
        <button type="button" className="primary" onClick={() => setAdding(true)}>
          Add
        </button>
      </div>
      <AccessLevels />
      {adding && <AddUserForm onDone={() => setAdding(false)} />}
      {messaging && <MessageDialog people={messaging.people} current={messaging.current} onDone={() => setMessaging(null)} />}
      <section className="card list">
        {loadingState([users]) ?? (
          <>
            <table className="static users-table">
              <thead>
                <tr>
                  <th className="check-cell">
                    <input
                      type="checkbox"
                      aria-label="Select all users shown who aren't admins"
                      checked={allTicked}
                      ref={(box) => {
                        if (box) box.indeterminate = someTicked && !allTicked;
                      }}
                      disabled={selectable.length === 0}
                      onChange={(e) =>
                        setSelectedIds((ids) => {
                          const next = new Set(ids);
                          for (const u of selectable) {
                            if (e.target.checked) next.add(u.id);
                            else next.delete(u.id);
                          }
                          return next;
                        })
                      }
                    />
                  </th>
                  <th>First name</th>
                  <th>Last name</th>
                  <SortHeader label="Email" column="email" sort={sort} onSort={setSort} />
                  <th>Access level</th>
                  <th>Linked to</th>
                  <th>Status</th>
                  <th>Actions</th>
                  <SortHeader label="Last seen" column="last_seen_at" sort={sort} onSort={setSort} />
                  <SortHeader label="Last signed in" column="last_sign_in_at" sort={sort} onSort={setSort} className="hide-sm" />
                </tr>
              </thead>
              <tbody>
                {all.map((u) => (
                  <tr key={u.id} hidden={!visible.includes(u)} className={u.disabled_at ? "disabled-user" : undefined}>
                    <td className="check-cell">
                      <input
                        type="checkbox"
                        aria-label={`Select ${u.email}`}
                        // Admin accounts, and your own, can't be disabled or deleted.
                        disabled={!canManage(u, userId)}
                        title={canManage(u, userId) ? undefined : u.id === userId ? "You can't disable or delete your own account." : "Admin accounts can't be disabled or deleted."}
                        checked={selectedIds.has(u.id) && canManage(u, userId)}
                        onChange={(e) => toggle(u, e.target.checked)}
                      />
                    </td>
                    {(["first_name", "last_name"] as const).map((field) => (
                      <td key={field}>
                        <input
                          className={`name-input${u[field] ? "" : " missing"}`}
                          // Remounts with the saved name whenever it changes, or when a change fails.
                          key={`${u[field]}-${failedSaves}`}
                          defaultValue={u[field] ?? ""}
                          placeholder={`Add a ${NAME_LABELS[field].toLowerCase()}`}
                          autoComplete="off"
                          maxLength={100}
                          aria-label={`${NAME_LABELS[field]} for ${u.email}`}
                          disabled={setName.isPending && setName.variables?.user.id === u.id}
                          onBlur={(event) => {
                            const value = event.target.value.trim();
                            if (value === (u[field] ?? "")) return;
                            // A name can be changed but not removed.
                            if (!value) {
                              event.target.value = u[field] ?? "";
                              return notify("error", `${u.email} needs a ${NAME_LABELS[field].toLowerCase()}.`);
                            }
                            setName.mutate({ user: u, field, value }, { onError: () => setFailedSaves((n) => n + 1) });
                          }}
                          onKeyDown={(event) => {
                            if (event.key === "Enter") event.currentTarget.blur();
                          }}
                        />
                      </td>
                    ))}
                    {/* Long addresses are cut short; the whole one shows on hover. */}
                    <td className="email-cell" title={u.email ?? undefined}>
                      <OrDash>{u.email}</OrDash>
                      {u.id === userId && <span className="muted small"> (you)</span>}
                    </td>
                    <td className="role-cell">
                      <select
                        aria-label={`Access level for ${u.email}`}
                        value={accessLevelOf(u)}
                        // You can't change your own level, and the database keeps at least one admin.
                        // A disabled account can't be made an admin: enable it first.
                        disabled={u.id === userId || Boolean(u.disabled_at) || (setRole.isPending && setRole.variables?.user.id === u.id)}
                        onChange={(e) => setRole.mutate({ user: u, level: e.target.value as AccessLevel })}
                      >
                        {ALL_ACCESS_LEVELS.map((value) => (
                          <option key={value} value={value}>
                            {ACCESS_LEVEL_LABELS[value]}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="link-cell">
                      {roleLink(u.role) === "factory" ? (
                        <select
                          aria-label={`Factory for ${u.email}`}
                          value={u.factory_id ?? ""}
                          disabled={factories.isPending || (setFactory.isPending && setFactory.variables?.user.id === u.id)}
                          onChange={(e) => setFactory.mutate({ user: u, factory_id: e.target.value || null })}
                        >
                          <option value="">Not linked</option>
                          {factories.data?.map((f) => (
                            <option key={f.id} value={f.id}>
                              {f.name}
                            </option>
                          ))}
                        </select>
                      ) : roleLink(u.role) === "organization" ? (
                        <>
                        <select
                          aria-label={`Organization for ${u.email}`}
                          value={u.organization_id ?? ""}
                          disabled={organizations.isPending || (setOrganization.isPending && setOrganization.variables?.user.id === u.id)}
                          onChange={(e) => setOrganization.mutate({ user: u, organization_id: e.target.value || null })}
                        >
                          <option value="">Not linked</option>
                          {organizations.data?.map((o) => (
                            <option key={o.id} value={o.id}>
                              {o.name}
                            </option>
                          ))}
                        </select>
                        {alsoOrganizations(u).length > 0 && (
                          <span className="muted small block" title="Through their person, who is with these organizations too">
                            Also {alsoOrganizations(u).join(", ")}
                          </span>
                        )}
                        </>
                      ) : roleLink(u.role) === "athlete" ? (
                        <select
                          aria-label={`Athlete for ${u.email}`}
                          value={u.athlete_id ?? ""}
                          disabled={athletes.isPending || (setAthlete.isPending && setAthlete.variables?.user.id === u.id)}
                          onChange={(e) => setAthlete.mutate({ user: u, athlete_id: e.target.value || null })}
                        >
                          <option value="">Not linked</option>
                          {athletes.data?.map((a) => (
                            <option key={a.id} value={a.id}>
                              {fullName(a)}
                            </option>
                          ))}
                        </select>
                      ) : u.automation ? (
                        // An automation account works for a real, active account, and shares its Scrapbook.
                        <select
                          aria-label={`Works for, for ${u.email}`}
                          value={u.works_for ?? ""}
                          disabled={setWorksFor.isPending && setWorksFor.variables?.user.id === u.id}
                          onChange={(e) => setWorksFor.mutate({ user: u, works_for: e.target.value || null })}
                        >
                          <option value="">Works for nobody</option>
                          {all
                            .filter((p) => !p.automation && !p.disabled_at)
                            .map((p) => (
                              <option key={p.id} value={p.id}>
                                Works for {userName(p)}
                              </option>
                            ))}
                        </select>
                      ) : (
                        <Dash />
                      )}
                      {/* The automation accounts working for this person. */}
                      {!u.automation && all.some((p) => p.works_for === u.id) && (
                        <span className="muted small block">
                          Automation:{" "}
                          {all
                            .filter((p) => p.works_for === u.id)
                            .map(userName)
                            .join(", ")}
                        </span>
                      )}
                      {/* The person this account is, among the factory's or organization's People. */}
                      {personOf(u) && (
                        <span className="muted small block">
                          Person: <Link to={`/contacts/${u.contact_id}`}>{personOf(u)}</Link>
                        </span>
                      )}
                    </td>
                    <td>
                      {u.disabled_at ? (
                        <span className="badge disabled-badge" title={`Disabled on ${formatDate(u.disabled_at)}`}>
                          Disabled
                        </span>
                      ) : (
                        <span className="badge active-badge">Active</span>
                      )}
                    </td>
                    <td>
                      <div className="action-cell">
                      {/* See the app as they do, read only, in a new tab. Not for admins, or accounts without access. */}
                      {u.role && u.role !== "admin" && !u.disabled_at && (
                        <button type="button" className="link-button small" onClick={() => openViewAs(u.id)}>
                          View as
                        </button>
                      )}
                      {/* Not for your own account: you'd only be leaving yourself a note. */}
                      {u.id !== userId && (
                        <MessageStatus
                          message={messages.get(u.id)}
                          onOpen={() => setMessaging({ people: [{ id: u.id, name: personName(u) }], current: messages.get(u.id) })}
                        />
                      )}
                      </div>
                    </td>
                    <td>
                      <LastSeen at={u.last_seen_at} />
                    </td>
                    <td className="hide-sm">
                      {u.last_sign_in_at ? (
                        <time dateTime={u.last_sign_in_at} title={formatDateTime(u.last_sign_in_at)}>
                          {formatDate(u.last_sign_in_at)}
                        </time>
                      ) : (
                        <span className="muted">Never</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="empty no-match" hidden={visible.length > 0}>
              No matches.
            </p>
          </>
        )}
      </section>
      <ViewAsLog />
    </>
  );
}

// Who viewed the app as whom (View as on each user), newest first.
function ViewAsLog() {
  const log = useQuery({
    queryKey: ["view_as_sessions"],
    queryFn: async () =>
      unwrap(
        await supabase
          .from("view_as_sessions")
          .select("id, viewer_name, target_name, target_role, started_at, expires_at, stopped_at")
          .order("started_at", { ascending: false })
          .limit(20),
      ),
  });
  const rows = log.data ?? [];
  const ended = (r: (typeof rows)[number]) => {
    const at = r.stopped_at && r.stopped_at < r.expires_at ? r.stopped_at : r.expires_at;
    return at <= new Date().toISOString() ? formatDateTime(at) : "Still open";
  };
  return (
    <section className="card section">
      <h2>
        View as log <Count n={rows.length} />
      </h2>
      <p className="muted small">
        <strong>View as</strong>, under a user&apos;s status, opens the Dashboard in a new tab as they see it, read only, for up
        to 30 minutes. Nothing can be changed, and they aren&apos;t told. Each view is listed here.
      </p>
      {loadingState([log]) ??
        (rows.length ? (
          <table className="static">
            <thead>
              <tr>
                <th>Started</th>
                <th>Admin</th>
                <th>Viewed as</th>
                <th>Ended</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id}>
                  <td>{formatDateTime(r.started_at)}</td>
                  <td>
                    <OrDash>{r.viewer_name}</OrDash>
                  </td>
                  <td>
                    <OrDash>{r.target_name}</OrDash>
                    {r.target_role && <span className="muted small"> ({ROLE_LABELS[r.target_role as Role] ?? r.target_role})</span>}
                  </td>
                  <td>{ended(r)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <p className="empty">Nobody has used View as yet.</p>
        ))}
    </section>
  );
}

// What a user is, and what each access level can see, above the list. Must follow PAGES (src/lib/constants.ts).
const ACCESS_LEVELS: [AccessLevel, string, string][] = [
  ["admin", "—", "Everything: orders, clients, production, marketing, reports and settings, including this page."],
  ["admin_automation", "—", "Exactly what an Admin sees and changes, for an account an automation signs in with. Gets no emails."],
  ["factory", "A factory", "The orders assigned to that factory, with their files, delivery details and shipping, its details and contacts, and the tasks and projects MARGEN gives it. Never prices."],
  [
    "club",
    "One or more organizations",
    "Those organizations' orders and their prices, Submit an order, and their contacts. A club user belongs to the organization set here and to every organization their contact belongs to.",
  ],
  ["marketing", "—", "Athletes, Events and Calls, and every project and task, changing only the projects they run and the tasks they're given. Never orders."],
  ["marketing_automation", "—", "Exactly what a Marketing user sees and changes, for an account an automation signs in with. Gets no emails."],
  ["designer", "—", "The tasks they're given, and the projects those tasks are in."],
  ["athlete", "An athlete", "Their own athlete page, and Events."],
  ["dealer", "—", "The Dashboard and Events for now, until MARGEN decides what dealers see."],
];

function AccessLevels() {
  return (
    <section className="card section access-levels">
      <p>
        A user is anyone who can sign in to the Dashboard. Their <strong>access level</strong> decides which pages they see.
        Factory, Club and Athlete users are also <strong>linked to</strong> one factory, organization or athlete, and see
        only its records. Everyone has the Dashboard, the User guide and Bug reports. <strong>Disable</strong> stops someone
        signing in and keeps their account; <strong>Delete</strong> removes it for good.
      </p>
      <table className="static">
        <thead>
          <tr>
            <th>Access level</th>
            <th>Linked to</th>
            <th>Sees</th>
          </tr>
        </thead>
        <tbody>
          {ACCESS_LEVELS.map(([role, link, sees]) => (
            <tr key={role}>
              <td data-label="Access level">
                <strong>{ACCESS_LEVEL_LABELS[role]}</strong>
              </td>
              <td data-label="Linked to">{link}</td>
              <td data-label="Sees">{sees}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

// A green dot and "Online now" for someone who had the app open in the last few minutes; otherwise when they were.
function LastSeen({ at }: { at: string | null }) {
  if (!at) return <span className="muted">Never</span>;
  if (isOnline(at))
    return (
      <span className="presence online" title={`Seen ${formatDateTime(at)}`}>
        <span className="presence-dot" aria-hidden="true" /> Online now
      </span>
    );
  return (
    <span className="presence" title={`Seen ${formatDateTime(at)}`}>
      <span className="presence-dot" aria-hidden="true" /> {timeAgo(at)}
    </span>
  );
}
