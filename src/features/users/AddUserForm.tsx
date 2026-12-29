import { useState } from "react";
import { Dialog } from "../../components/Dialog";
import { useNotice } from "../../components/Notice";
import { EmailInput, Needed, Optional } from "../../components/ui";
import { type Created, createUser } from "../../data/createUser";
import { useDbAction } from "../../data/mutations";
import { useAthletes, useFactories, useOrganizations } from "../../data/queries";
import { fullName } from "../../lib/format";
import { formValues } from "../../lib/forms";
import { ACCESS_LEVEL_LABELS, ALL_ACCESS_LEVELS, type AccessLevel, fromAccessLevel, roleLink } from "../../lib/roles";

const MIN_PASSWORD = 8;

export function AddUserForm({ onDone }: { onDone: () => void }) {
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
