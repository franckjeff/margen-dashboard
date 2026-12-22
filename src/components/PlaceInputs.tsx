import { useState, type ReactNode } from "react";
import { COUNTRIES, UNITED_STATES, US_STATE_NAMES, normalizeCountry, normalizeUsState } from "../lib/places";

// The Country and State boxes, the same on every form. Country is a list, A to Z (Brazil, China, Fiji, France, French
// Polynesia, Hong Kong, Portugal, United States; events add Australia and New Zealand); with United States chosen, State lists the US states in full, otherwise it's typed as a
// region. A value saved before the lists existed still shows, written in full where it can be ("USA, HI" shows as
// United States, Hawaii). The fields are named countryName and stateName, so forms read them as before.
export function PlaceInputs({
  countryName,
  stateName,
  country,
  state,
  countryLabel = "Country",
  stateLabel = "State / region",
  required = false,
  showState = true,
  countries = COUNTRIES,
}: {
  countryName: string;
  stateName: string;
  country?: string | null;
  state?: string | null;
  countryLabel?: ReactNode;
  stateLabel?: ReactNode;
  required?: boolean;
  // The quote form asks for a country only.
  showState?: boolean;
  // The countries to choose from: the app's list, unless a form offers more.
  countries?: readonly string[];
}) {
  const [chosen, setChosen] = useState(normalizeCountry(country));
  const inUs = chosen === UNITED_STATES;
  const startState = inUs ? normalizeUsState(state) : (state ?? "").trim();
  const otherCountry = chosen && !countries.includes(chosen) ? chosen : null;
  const otherState = inUs && startState && !US_STATE_NAMES.includes(startState) ? startState : null;

  const countryBox = (
    <label>
      {countryLabel}
      <select name={countryName} required={required} value={chosen} onChange={(e) => setChosen(e.target.value)}>
        <option value="">Choose a country…</option>
        {/* A to Z, with a saved country that isn't in the list in its place. */}
        {[...countries, ...(otherCountry ? [otherCountry] : [])]
          .sort((a, b) => a.localeCompare(b))
          .map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
      </select>
    </label>
  );
  if (!showState) return countryBox;
  return (
    <div className="field-row">
      <label>
        {stateLabel}
        {inUs ? (
          // Its key changes with the country, so it starts again from the saved state each time.
          <select key="us" name={stateName} defaultValue={startState}>
            <option value="">Choose a state…</option>
            {US_STATE_NAMES.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
            {otherState && <option value={otherState}>{otherState}</option>}
          </select>
        ) : (
          <input key="other" name={stateName} autoComplete="off" maxLength={100} defaultValue={chosen === normalizeCountry(country) ? startState : ""} />
        )}
      </label>
      {countryBox}
    </div>
  );
}
