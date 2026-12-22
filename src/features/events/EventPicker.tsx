import { useQueryClient } from "@tanstack/react-query";
import { useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Dialog } from "../../components/Dialog";
import { useNotice } from "../../components/Notice";
import { PlaceInputs } from "../../components/PlaceInputs";
import { SearchSelect, type SearchOption } from "../../components/SearchSelect";
import { FormButtons, Needed, Optional } from "../../components/ui";
import { keys, useEvents, type RaceEvent } from "../../data/queries";
import { formatDay } from "../../lib/format";
import { EVENT_COUNTRIES } from "../../lib/places";
import { DbError, messageOf, supabase } from "../../lib/supabase";
import { today } from "./EventsPage";

// The race an order is for, chosen from Events: type to search the upcoming events, or add the one that's missing.
// Anyone but an admin who adds an event gets it checked: every admin is emailed about it. The chosen event's id goes
// in a hidden field named `name`, as a select's would.

const eventOption = (e: RaceEvent): SearchOption => ({
  value: e.id,
  label: e.name,
  hint: [formatDay(e.event_date), [e.state, e.country].filter(Boolean).join(", ")].filter(Boolean).join(" · "),
});

export function EventPicker({ name = "event_id", label }: { name?: string; label: ReactNode }) {
  const events = useEvents();
  const queryClient = useQueryClient();
  const [chosen, setChosen] = useState("");
  const [adding, setAdding] = useState(false);
  // Bumped when one is added here, so the box starts again showing it.
  const [added, setAdded] = useState(0);
  const now = today();
  const options = (events.data ?? []).filter((e) => e.event_date >= now || e.id === chosen).map(eventOption);
  return (
    <>
      <SearchSelect
        name={name}
        label={label}
        options={options}
        defaultValue={chosen}
        emptyLabel="No race"
        disabled={events.isPending}
        onChange={setChosen}
        key={`${events.data ? "ready" : "loading"}-${added}`}
      />
      <p className="small muted">
        Not in the list?{" "}
        <button type="button" className="link-button" onClick={() => setAdding(true)}>
          Add a new event
        </button>
      </p>
      {/* Outside the order's form on the page, so the two forms don't nest. */}
      {adding &&
        createPortal(
          <Dialog title="Add event" onClose={() => setAdding(false)}>
            <NewEventForm
              onCancel={() => setAdding(false)}
              onAdded={async (id) => {
                await queryClient.refetchQueries({ queryKey: keys.events });
                setChosen(id);
                setAdded((n) => n + 1);
                setAdding(false);
              }}
            />
          </Dialog>,
          document.body,
        )}
    </>
  );
}

// A new event: its name, date and where it is.
export function NewEventForm({ onCancel, onAdded }: { onCancel: () => void; onAdded: (id: string) => void | Promise<void> }) {
  const { notify } = useNotice();
  const [busy, setBusy] = useState(false);
  return (
    <form
      className="stack"
      onSubmit={async (event) => {
        // The dialog sits in the order form's React tree: its submit mustn't reach the order's.
        event.preventDefault();
        event.stopPropagation();
        const v = Object.fromEntries([...new FormData(event.currentTarget)].map(([k, x]) => [k, String(x).trim()]));
        if (!v.name || !v.event_date) return notify("error", "The event needs a name and a date.");
        setBusy(true);
        try {
          const { data: row, error } = await supabase
            .from("events")
            .insert({ name: v.name, event_date: v.event_date, state: v.state || null, country: v.country || null })
            .select("id")
            .single();
          if (error) throw new DbError(error);
          await onAdded(row.id);
        } catch (problem) {
          notify("error", `Couldn't add the event: ${messageOf(problem)}`);
        } finally {
          setBusy(false);
        }
      }}
    >
      <p className="muted small">It&apos;s chosen for this order once it&apos;s added. MARGEN checks every new event.</p>
      <label>
        <Needed>Name</Needed>
        <input name="name" required autoFocus autoComplete="off" maxLength={200} placeholder="e.g. Molokai Hoe" />
      </label>
      <label>
        <Needed>Date</Needed>
        <input type="date" name="event_date" required min={today()} />
      </label>
      <PlaceInputs
        countryName="country"
        stateName="state"
        countryLabel={<Optional>Country</Optional>}
        stateLabel={<Optional>State / region</Optional>}
        countries={EVENT_COUNTRIES}
      />
      <FormButtons label="Add event" cancel={onCancel} busy={busy} />
    </form>
  );
}
