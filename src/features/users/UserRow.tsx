import { useState } from "react";
import { Link } from "react-router";
import { useSignedIn } from "../../auth/AuthProvider";
import { useNotice } from "../../components/Notice";
import { Dash, OrDash } from "../../components/ui";
import type { User } from "../../data/queries";
import { formatDate, formatDateTime, fullName } from "../../lib/format";
import { isOnline, timeAgo } from "../../lib/presence";
import { ACCESS_LEVEL_LABELS, ALL_ACCESS_LEVELS, type AccessLevel, accessLevelOf, roleLink } from "../../lib/roles";
import { openViewAs } from "../../lib/viewAs";
import { DesignFoldersButton } from "../designs/DesignLocations";
import { MessageStatus, type UserMessage } from "./userMessages";
import { userName } from "./userSort";
import { linksToAthlete, NAME_LABELS, type UserChanges } from "./userChanges";

// Every account but an Admin's can be disabled or deleted, and never your own.
export const canManage = (u: User, me: string) => u.id !== me && u.role !== "admin";

// One account in the Users list. Its name, access level and links are changed in place.
export function UserRow({
  user: u,
  all,
  hidden,
  changes,
  selected,
  onSelect,
  message,
  onMessage,
}: {
  user: User;
  all: User[];
  hidden: boolean;
  changes: UserChanges;
  selected: boolean;
  onSelect: (on: boolean) => void;
  message: UserMessage | undefined;
  onMessage: () => void;
}) {
  const { userId } = useSignedIn();
  const { notify } = useNotice();
  const { factories, organizations, athletes, setRole, setName, setFactory, setOrganization, setAthlete, setWorksFor, alsoOrganizations, personOf } = changes;
  const [failedSaves, setFailedSaves] = useState(0);
  return (
    <tr hidden={hidden} className={u.disabled_at ? "disabled-user" : undefined}>
      <td className="check-cell">
        <input
          type="checkbox"
          aria-label={`Select ${u.email}`}
          // Admin accounts, and your own, can't be disabled or deleted.
          disabled={!canManage(u, userId)}
          title={canManage(u, userId) ? undefined : u.id === userId ? "You can't disable or delete your own account." : "Admin accounts can't be disabled or deleted."}
          checked={selected}
          onChange={(e) => onSelect(e.target.checked)}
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
        ) : linksToAthlete(u) ? (
          <select
            aria-label={`Athlete for ${u.email}`}
            value={u.athlete_id ?? ""}
            disabled={athletes.isPending || (setAthlete.isPending && setAthlete.variables?.user.id === u.id)}
            onChange={(e) => setAthlete.mutate({ user: u, athlete_id: e.target.value || null })}
          >
            <option value="">{u.role === "marketing" ? "Not an athlete" : "Not linked"}</option>
            {athletes.data?.map((a) => (
              <option key={a.id} value={a.id}>
                {fullName(a)}
              </option>
            ))}
          </select>
        ) : u.role === "designer" ? (
          <DesignFoldersButton designer={{ id: u.id, name: userName(u) }} />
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
            message={message}
            onOpen={onMessage}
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
