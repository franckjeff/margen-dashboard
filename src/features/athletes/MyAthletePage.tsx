import { Link, useNavigate } from "react-router";
import { FormButtons, OrDash, Optional, PanelHead, QueryGate } from "../../components/ui";
import { useNotice } from "../../components/Notice";
import { expectRows, useDbAction } from "../../data/mutations";
import { useAthletes, type Athlete } from "../../data/queries";
import { fullName, place } from "../../lib/format";
import { formValues, orNull } from "../../lib/forms";
import { supabase, unwrap } from "../../lib/supabase";

// An Athlete account's own page (#/my-athlete): the athlete an admin linked it to on the Users page. The database
// shows an Athlete account only that athlete, without notes, and lets it change the details but not add or delete
// athletes.
export function MyAthletePage({ editing = false }: { editing?: boolean }) {
  const athletes = useAthletes();
  return (
    <QueryGate queries={[athletes]}>
      {() => {
        const athlete = athletes.data![0];
        if (!athlete) {
          return (
            <>
              <h1>My athlete page</h1>
              <p className="empty">
                Your account isn&apos;t linked to an athlete page yet. Ask MARGEN to link it; it will show here once they have.
              </p>
            </>
          );
        }
        return <AthleteDetails athlete={athlete} editing={editing} />;
      }}
    </QueryGate>
  );
}

function AthleteDetails({ athlete, editing }: { athlete: Athlete; editing: boolean }) {
  return (
    <>
      <div className="page-head">
        <div className="title-block">
          <h1>{fullName(athlete)}</h1>
          <p className="muted">{place(athlete) || "No location yet"}</p>
        </div>
        {!editing && (
          <Link to="/my-athlete/edit" className="button">
            Edit
          </Link>
        )}
      </div>
      <div className="detail-grid stacked">
        <section className="card section">
          {editing ? (
            <MyAthleteForm athlete={athlete} />
          ) : (
            <>
              <h2>Details</h2>
              <dl className="details across">
                <div>
                  <dt>First name</dt>
                  <dd>{athlete.first_name}</dd>
                </div>
                <div>
                  <dt>Last name</dt>
                  <dd>{athlete.last_name}</dd>
                </div>
                <div>
                  <dt>State</dt>
                  <dd>
                    <OrDash>{athlete.state}</OrDash>
                  </dd>
                </div>
                <div>
                  <dt>Country</dt>
                  <dd>
                    <OrDash>{athlete.country}</OrDash>
                  </dd>
                </div>
              </dl>
            </>
          )}
        </section>
      </div>
    </>
  );
}

function MyAthleteForm({ athlete }: { athlete: Athlete }) {
  const navigate = useNavigate();
  const { notify } = useNotice();
  const save = useDbAction({
    tables: ["athletes"],
    run: async (row: Pick<Athlete, "first_name" | "last_name" | "state" | "country">) =>
      expectRows(unwrap(await supabase.from("athletes").update(row).eq("id", athlete.id).select("id")), "Your details weren't saved."),
    success: () => "Saved your details.",
    failure: () => "Couldn't save your details",
  });
  return (
    <>
      <PanelHead title="Edit your details" close="/my-athlete" />
      <form
        className="stack"
        onSubmit={(event) => {
          const v = formValues(event);
          const row = { first_name: v.first_name, last_name: v.last_name, state: orNull(v.state), country: orNull(v.country) };
          if (!row.first_name || !row.last_name) return notify("error", "Your page needs a first and last name.");
          save.mutate(row, { onSuccess: () => navigate("/my-athlete") });
        }}
      >
        <label>
          First name
          <input name="first_name" required autoFocus autoComplete="off" defaultValue={athlete.first_name} />
        </label>
        <label>
          Last name
          <input name="last_name" required autoComplete="off" defaultValue={athlete.last_name} />
        </label>
        <label>
          <Optional>State</Optional>
          <input name="state" autoComplete="off" defaultValue={athlete.state ?? ""} placeholder="e.g. Hawaii" />
        </label>
        <label>
          <Optional>Country</Optional>
          <input name="country" autoComplete="off" defaultValue={athlete.country ?? ""} placeholder="e.g. United States" />
        </label>
        <FormButtons label="Save changes" cancel="/my-athlete" busy={save.isPending} />
      </form>
    </>
  );
}
