import { Link, useNavigate } from "react-router";
import { FormButtons, PanelHead, QueryGate } from "../../components/ui";
import { useNotice } from "../../components/Notice";
import { expectRows, useDbAction } from "../../data/mutations";
import { useAthletes, type Athlete } from "../../data/queries";
import { fullName, place } from "../../lib/format";
import { formValues } from "../../lib/forms";
import { supabase, unwrap } from "../../lib/supabase";
import { AthleteDetails, AthleteInputs, athleteRow, type AthleteRow } from "./athleteFields";
import { AthleteRaces } from "../events/AthleteRaces";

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
        return <AthletePageBody athlete={athlete} editing={editing} />;
      }}
    </QueryGate>
  );
}

function AthletePageBody({ athlete, editing }: { athlete: Athlete; editing: boolean }) {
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
              <AthleteDetails athlete={athlete} />
              <p className="muted small">Your clubs, sponsors and status are set by MARGEN.</p>
            </>
          )}
        </section>
        {!editing && (
          <section className="card section">
            <AthleteRaces athleteId={athlete.id} />
          </section>
        )}
      </div>
    </>
  );
}

function MyAthleteForm({ athlete }: { athlete: Athlete }) {
  const navigate = useNavigate();
  const { notify } = useNotice();
  const save = useDbAction({
    tables: ["athletes"],
    run: async (row: AthleteRow) =>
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
          const row = athleteRow(v, false);
          if (!row.first_name || !row.last_name) return notify("error", "Your page needs a first and last name.");
          save.mutate(row, { onSuccess: () => navigate("/my-athlete") });
        }}
      >
        <AthleteInputs athlete={athlete} margen={false} />
        <FormButtons label="Save changes" cancel="/my-athlete" busy={save.isPending} />
      </form>
    </>
  );
}
