import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useNotice } from "../../components/Notice";
import { invalidate } from "../../data/mutations";
import { useUsers, type Athlete } from "../../data/queries";
import { createUser } from "../../data/createUser";
import { messageOf } from "../../lib/supabase";
import { signInMessage } from "../contacts/People";
import { accountOfAthlete } from "../users/userChanges";
import { fullName } from "../../lib/format";

// Whether an athlete can sign in, with Let them sign in when they can't. Shown on the athlete's page and on their contact's.
export function AthleteSignIn({ athlete }: { athlete: Pick<Athlete, "id" | "contact_id" | "first_name" | "last_name" | "email"> }) {
  const users = useUsers();
  const { notify } = useNotice();
  const queryClient = useQueryClient();
  const [busy, setBusy] = useState(false);
  const account = accountOfAthlete(users.data, athlete.id);
  if (!users.data) return null;
  if (account)
    return <span className={`status ${account.disabled_at ? "tone-muted" : "tone-success"}`}>{account.disabled_at ? "Sign-in disabled" : "Can sign in"}</span>;
  const signIn = async () => {
    if (!athlete.email) return notify("error", `${fullName(athlete)} needs an email before they can sign in. Add it with Edit under Contact.`);
    setBusy(true);
    try {
      const created = await createUser({
        email: athlete.email,
        first_name: athlete.first_name,
        last_name: athlete.last_name,
        role: "athlete",
        factory_id: null,
        organization_id: null,
        athlete_id: athlete.id,
        password: "",
        contact_id: athlete.contact_id,
      });
      const msg = signInMessage(fullName(athlete), created);
      notify(msg.kind, msg.text, { keep: msg.kind === "error" });
      await invalidate(queryClient, "profiles");
    } catch (error) {
      notify("error", `Couldn't give ${fullName(athlete)} a sign-in: ${messageOf(error)}`);
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <span className="status tone-muted">Can't sign in</span>{" "}
      <button type="button" className="link-button small" disabled={busy} onClick={signIn}>
        {busy ? "Making their sign-in…" : "Let them sign in"}
      </button>
    </>
  );
}
