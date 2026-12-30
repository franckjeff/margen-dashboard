import { useNotice } from "../../components/Notice";
import { FormButtons } from "../../components/ui";
import { saveAthlete, useSaveRecord, type AthleteSave } from "../../data/mutations";
import type { Athlete } from "../../data/queries";
import { addressMessage, addressMissing, fullName } from "../../lib/format";
import { formValues } from "../../lib/forms";
import { AthleteInputs, athleteRow } from "./athleteFields";

// Adding an athlete, or changing one, for admins and Marketing users. An athlete's own page has its own form.
export function AthleteForm({ athlete }: { athlete?: Athlete }) {
  const save = useSaveRecord("athletes", (row, id) => saveAthlete(row as AthleteSave, id));
  const { notify } = useNotice();
  const back = athlete ? `/athletes/${athlete.id}` : "/athletes";
  return (
    <>
      <form
        className="stack"
        onSubmit={(event) => {
          const v = formValues(event);
          const row = athleteRow(v, true);
          if (!v.first_name?.trim() || !v.last_name?.trim()) return notify("error", "The athlete needs a first and last name.");
          const missing = addressMissing(v, { recipient: null, phone: "phone" });
          if (missing.length) return notify("error", addressMessage(missing));
          save.mutate({ row, id: athlete?.id, label: fullName({ first_name: v.first_name, last_name: v.last_name }) });
        }}
      >
        <AthleteInputs athlete={athlete} margen />
        <FormButtons label={athlete ? "Save changes" : "Add athlete"} cancel={back} busy={save.isPending} />
      </form>
    </>
  );
}
