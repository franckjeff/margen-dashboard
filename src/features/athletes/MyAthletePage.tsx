import { Link, useNavigate } from "react-router";
import { Dialog } from "../../components/Dialog";
import { FormButtons, QueryGate } from "../../components/ui";
import { useSignedIn } from "../../auth/AuthProvider";
import { useNotice } from "../../components/Notice";
import { saveAthlete, useDbAction, type AthleteSave } from "../../data/mutations";
import { useAthletes, type Athlete } from "../../data/queries";
import { addressMissing, addressMessage } from "../../lib/format";
import { formValues } from "../../lib/forms";
import { AthletePhoto } from "./AthletePhoto";
import { AthleteInputs, athleteRow } from "./athleteFields";
import { AthleteFacts, AthleteSeason, AthleteTitle } from "./athletePageParts";
import { AthleteRaces } from "../events/AthleteRaces";

// An Athlete account's own page (#/my-athlete): the athlete an admin linked it to on the Users page. The database
// shows an Athlete account only that athlete, without notes, and lets it change the details but not add or delete
// athletes. A Marketing account linked to an athlete has this page too; it sees every athlete, so theirs is picked out.
export function MyAthletePage({ editing = false }: { editing?: boolean }) {
  const { role, athleteId } = useSignedIn();
  const athletes = useAthletes();
  return (
    <QueryGate queries={[athletes]}>
      {() => {
        const athlete = role === "athlete" ? athletes.data![0] : athletes.data!.find((a) => a.id === athleteId);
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
  const navigate = useNavigate();
  return (
    <div className="record-page athlete-page">
      <AthletePhoto
        athlete={athlete}
        actions={
          <Link to="/my-athlete/edit" className="button">
            Edit details
          </Link>
        }
      >
        <AthleteTitle athlete={athlete}>
          <span className="muted small">Set by MARGEN</span>
        </AthleteTitle>
      </AthletePhoto>
      <p className="muted small photo-privacy">Your small photo is shown to other athletes on events you&apos;re going to.</p>
      <section className="card" aria-label="Your details">
        <AthleteSeason athleteId={athlete.id} />
        <AthleteFacts athlete={athlete} editTo="/my-athlete/edit" />
      </section>
      <section className="card section">
        <AthleteRaces athleteId={athlete.id} />
      </section>
      {editing && (
        <Dialog title="Edit your details" onClose={() => navigate("/my-athlete")}>
          <MyAthleteForm athlete={athlete} />
        </Dialog>
      )}
    </div>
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
      <form
        className="stack"
        onSubmit={(event) => {
          const v = formValues(event);
          const row = athleteRow(v, false);
          if (!v.first_name?.trim() || !v.last_name?.trim()) return notify("error", "Your page needs a first and last name.");
          const missing = addressMissing(v, { recipient: null, phone: "phone" });
          if (missing.length) return notify("error", addressMessage(missing));
          save.mutate(row, { onSuccess: () => navigate("/my-athlete") });
        }}
      >
        <AthleteInputs athlete={athlete} margen={false} />
        <FormButtons label="Save changes" cancel="/my-athlete" busy={save.isPending} />
      </form>
    </>
  );
}
