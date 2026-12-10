import { Link, useNavigate } from "react-router";
import { FormButtons, PanelHead, QueryGate } from "../../components/ui";
import { useNotice } from "../../components/Notice";
import { saveAthlete, useDbAction, type AthleteSave } from "../../data/mutations";
import { useAthletes, type Athlete } from "../../data/queries";
import { fullName, hasAddressPart, place } from "../../lib/format";
import { formValues } from "../../lib/forms";
import { AthleteDetails, AthleteInputs, athleteRow } from "./athleteFields";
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
    run: (row: AthleteSave) => saveAthlete(row, athlete.id),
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
          if (!v.first_name?.trim() || !v.last_name?.trim()) return notify("error", "Your page needs a first and last name.");
          if (hasAddressPart(v) && !v.phone?.trim()) return notify("error", "Add a phone number: an address always comes with a phone, for deliveries.");
          save.mutate(row, { onSuccess: () => navigate("/my-athlete") });
        }}
      >
        <AthleteInputs athlete={athlete} margen={false} />
        <FormButtons label="Save changes" cancel="/my-athlete" busy={save.isPending} />
      </form>
    </>
  );
}
