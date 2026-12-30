import { useEffect } from "react";
import { useSearchParams } from "react-router";
import { useSignedIn } from "../../auth/AuthProvider";
import type { RaceEvent } from "../../data/queries";
import { fullName } from "../../lib/format";
import { setUiValue, useUiState } from "../../lib/uiState";
import { monthLabel, monthsOf } from "./eventDates";
import type { EventPeople } from "./eventPeople";

// The filters of the Events list and calendar live in the link (#/events?country=…&region=…&month=…&athletes=…), so a
// filtered view can be shared. They're also remembered: opening Events again with none in the link brings back the
// last ones. The list and the calendar share them all but the month: there, the link's month is the one shown.
const SHARED_KEYS = ["country", "region", "athletes"] as const;
const LIST_KEYS = [...SHARED_KEYS, "month"] as const;
type FilterKey = (typeof LIST_KEYS)[number];
const LAST_FILTERS = "eventsListFilters";
// The filters' choice for events with no country or region, or no athlete going.
const NONE = "none";
// The Athletes filter's choices besides one athlete: events with anyone going, and an athlete's own.
const WITH = "with";
const MINE = "mine";
export const CALENDAR_MONTH = "eventsCalendarMonth";

// The calendar's link with the filters chosen now, at the month last looked at.
export function useCalendarLink() {
  const [last] = useUiState(LAST_FILTERS, "");
  const [month] = useUiState(CALENDAR_MONTH, "");
  const next = new URLSearchParams();
  if (month) next.set("month", month);
  const from = new URLSearchParams(last);
  for (const k of SHARED_KEYS) if (from.get(k)) next.set(k, from.get(k)!);
  return next.size ? `/events/calendar?${next}` : "/events/calendar";
}

function useFilterParams(view: "list" | "calendar") {
  const keys: readonly FilterKey[] = view === "list" ? LIST_KEYS : SHARED_KEYS;
  const [params, setParams] = useSearchParams();
  const [last] = useUiState(LAST_FILTERS, "");
  const pick = (from: URLSearchParams) => {
    const kept = new URLSearchParams();
    for (const k of keys) if (from.get(k)) kept.set(k, from.get(k)!);
    return kept;
  };
  // Keeps the list's month as it was when the calendar's filters change.
  const remember = (from: URLSearchParams) => {
    const next = new URLSearchParams(last);
    for (const k of keys) {
      if (from.get(k)) next.set(k, from.get(k)!);
      else next.delete(k);
    }
    setUiValue(LAST_FILTERS, next.toString());
  };
  const now = pick(params).toString();
  useEffect(() => {
    const kept = pick(new URLSearchParams(last));
    if (!params.size && kept.size) setParams(kept, { replace: true });
    // Only when the page opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // Remembers the filters in the link, however they got there (a shared link included).
  useEffect(() => {
    if (now) remember(new URLSearchParams(now));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [now]);
  const write = (next: URLSearchParams) => {
    setParams(next, { replace: true });
    remember(next);
  };
  const get = (key: FilterKey) => params.get(key) ?? "";
  const set = (key: FilterKey) => (value: string) => {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value);
    else next.delete(key);
    write(next);
  };
  const clear = () => {
    const next = new URLSearchParams(params);
    for (const k of keys) next.delete(k);
    write(next);
  };
  return { get, set, clear };
}

// The filter boxes, and which events they show. Each only offers what the events have. Whoever sees who goes gets the
// Athletes filter. The month box is the list's only.
export function useEventFilters(all: RaceEvent[], people: EventPeople, view: "list" | "calendar") {
  const { role } = useSignedIn();
  const mayBeGoing = role === "athlete" || Boolean(people.me);
  const filter = useFilterParams(view);
  const country = filter.get("country");
  const region = filter.get("region");
  const month = view === "list" ? filter.get("month") : "";
  const athlete = filter.get("athletes");
  const sorted = (values: string[]) => [...new Set(values)].sort((a, b) => a.localeCompare(b));
  const countries = sorted(all.flatMap((e) => (e.country ? [e.country] : [])));
  const countryNow = country === NONE || countries.includes(country) ? country : "";
  const inCountry = (e: RaceEvent) => countryNow === "" || (countryNow === NONE ? !e.country : e.country === countryNow);
  // Regions of the chosen country only, so the list stays short.
  const regions = sorted(all.filter(inCountry).flatMap((e) => (e.state ? [e.state] : [])));
  const regionNow = region === NONE || regions.includes(region) ? region : "";
  const months = [...new Set(all.flatMap(monthsOf))].sort();
  const monthNow = months.includes(month) ? month : "";
  // Athletes going to at least one event, A to Z; an athlete finds themselves under Only my events.
  const goingIds = new Set(all.flatMap((e) => e.athleteIds));
  const going = [...people.byId.values()].filter((a) => goingIds.has(a.id) && a.id !== people.me?.id);
  const known = athlete === NONE || athlete === WITH || (athlete === MINE && people.me) || going.some((a) => a.id === athlete);
  const athleteNow = people.seesGoing && known ? athlete : "";
  const shownFor = (e: RaceEvent) => {
    if (athleteNow === "") return true;
    if (athleteNow === NONE) return e.athleteIds.length === 0;
    if (athleteNow === WITH) return e.athleteIds.length > 0;
    return e.athleteIds.includes(athleteNow === MINE ? people.me!.id : athleteNow);
  };
  const shown = (e: RaceEvent) =>
    inCountry(e) &&
    (regionNow === "" || (regionNow === NONE ? !e.state : e.state === regionNow)) &&
    (monthNow === "" || monthsOf(e).includes(monthNow)) &&
    shownFor(e);

  const controls = (
    <>
      <select className="filter" aria-label="Filter by country" value={countryNow} onChange={(e) => filter.set("country")(e.target.value)}>
        <option value="">All countries</option>
        {countries.map((c) => (
          <option key={c} value={c}>
            {c}
          </option>
        ))}
        <option value={NONE}>No country</option>
      </select>
      <select className="filter" aria-label="Filter by region" value={regionNow} onChange={(e) => filter.set("region")(e.target.value)}>
        <option value="">All regions</option>
        {regions.map((s) => (
          <option key={s} value={s}>
            {s}
          </option>
        ))}
        <option value={NONE}>No region</option>
      </select>
      {view === "list" && (
        <select className="filter" aria-label="Filter by month" value={monthNow} onChange={(e) => filter.set("month")(e.target.value)}>
          <option value="">All months</option>
          {months.map((m) => (
            <option key={m} value={m}>
              {monthLabel(m)}
            </option>
          ))}
        </select>
      )}
      {people.seesGoing && (
        <select className="filter" aria-label="Filter by athlete" value={athleteNow} onChange={(e) => filter.set("athletes")(e.target.value)}>
          <option value="">All athletes</option>
          {mayBeGoing && <option value={MINE}>Only my events</option>}
          <option value={WITH}>With athletes</option>
          <option value={NONE}>Without athletes</option>
          {going.length > 0 && (
            <optgroup label="Going">
              {going.map((a) => (
                <option key={a.id} value={a.id}>
                  {fullName(a)}
                </option>
              ))}
            </optgroup>
          )}
        </select>
      )}
      {Boolean(countryNow || regionNow || monthNow || athleteNow) && (
        <button type="button" className="ghost small" onClick={filter.clear}>
          Clear filters
        </button>
      )}
    </>
  );
  return { controls, shown };
}
