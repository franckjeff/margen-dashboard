import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { useSignedIn } from "../../auth/AuthProvider";
import { useConfirm } from "../../components/Confirm";
import { SearchBox, useSearch } from "../../components/ListPage";
import { Count, loadingState } from "../../components/ui";
import { type AccountAction, manageUser } from "../../data/createUser";
import { invalidate, useDbAction } from "../../data/mutations";
import { type User, keys, useUsers } from "../../data/queries";
import { PRESENCE_EVERY_MS } from "../../lib/presence";
import { ACCESS_LEVEL_LABELS, ALL_ACCESS_LEVELS, type AccessLevel, accessLevelOf } from "../../lib/roles";
import { useUserChanges } from "./userChanges";
import { UserRow, canManage } from "./UserRow";
import { useUiState } from "../../lib/uiState";
import { AccessLevels } from "./AccessLevels";
import { AddUserForm } from "./AddUserForm";
import { ViewAsLog } from "./ViewAsLog";
import { MessageDialog, type UserMessage, useUserMessages } from "./userMessages";
import { BY_EMAIL, SortHeader, type UserSort, sortUsers } from "./userSort";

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

export function UsersPage() {
  const ask = useConfirm();
  const users = useUsers();
  // Who's online changes by the minute: look again every minute while the list is open.
  const queryClient = useQueryClient();
  useEffect(() => {
    const timer = window.setInterval(() => void queryClient.invalidateQueries({ queryKey: keys.users }), PRESENCE_EVERY_MS);
    return () => window.clearInterval(timer);
  }, [queryClient]);
  const changes = useUserChanges(users.data);
  const { userId } = useSignedIn();
  const { query, setQuery, matches } = useSearch();
  const [adding, setAdding] = useState(false);
  // "" shows every access level.
  const [roleFilter, setRoleFilter] = useUiState<AccessLevel | "">("usersRole", "");
  const [sort, setSort] = useUiState<UserSort>("usersSortBy", BY_EMAIL);
  // Your own account is always first; the rest follow the chosen order.
  const all = sortUsers(users.data ?? [], sort, userId);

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

  const searchText = (u: User) => `${u.email} ${u.first_name ?? ""} ${u.last_name ?? ""} ${ACCESS_LEVEL_LABELS[accessLevelOf(u)]} ${changes.linkedName(u)}`.toLowerCase();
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
                  <UserRow
                    key={u.id}
                    user={u}
                    all={all}
                    hidden={!visible.includes(u)}
                    changes={changes}
                    selected={selectedIds.has(u.id) && canManage(u, userId)}
                    onSelect={(on) => toggle(u, on)}
                    message={messages.get(u.id)}
                    onMessage={() => setMessaging({ people: [{ id: u.id, name: personName(u) }], current: messages.get(u.id) })}
                  />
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
