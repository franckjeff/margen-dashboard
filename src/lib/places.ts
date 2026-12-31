// The countries and US states the app offers, always written out in full ("United States", "Hawaii"), so lists,
// filters and the athletes' Hawaiians group match. The database writes the same names whatever is typed or imported
// (private.normalize_country and private.normalize_us_state), so keep the two lists in step.

// Hong Kong stays in the list: the Hong Kong clubs, their deliveries and events use it.
// In A to Z order, as every Country list shows them.
export const COUNTRIES = ["Australia", "Brazil", "China", "Fiji", "France", "French Polynesia", "Hong Kong", "Portugal", "United States"] as const;
export const UNITED_STATES = "United States";
// Events also take place in New Zealand (races abroad), so their Country list adds it.
export const EVENT_COUNTRIES = [...COUNTRIES, "New Zealand"].sort((a, b) => a.localeCompare(b));

// The 50 states and the District of Columbia, by their two-letter codes.
export const US_STATES: Record<string, string> = {
  AL: "Alabama",
  AK: "Alaska",
  AZ: "Arizona",
  AR: "Arkansas",
  CA: "California",
  CO: "Colorado",
  CT: "Connecticut",
  DE: "Delaware",
  DC: "District of Columbia",
  FL: "Florida",
  GA: "Georgia",
  HI: "Hawaii",
  ID: "Idaho",
  IL: "Illinois",
  IN: "Indiana",
  IA: "Iowa",
  KS: "Kansas",
  KY: "Kentucky",
  LA: "Louisiana",
  ME: "Maine",
  MD: "Maryland",
  MA: "Massachusetts",
  MI: "Michigan",
  MN: "Minnesota",
  MS: "Mississippi",
  MO: "Missouri",
  MT: "Montana",
  NE: "Nebraska",
  NV: "Nevada",
  NH: "New Hampshire",
  NJ: "New Jersey",
  NM: "New Mexico",
  NY: "New York",
  NC: "North Carolina",
  ND: "North Dakota",
  OH: "Ohio",
  OK: "Oklahoma",
  OR: "Oregon",
  PA: "Pennsylvania",
  RI: "Rhode Island",
  SC: "South Carolina",
  SD: "South Dakota",
  TN: "Tennessee",
  TX: "Texas",
  UT: "Utah",
  VT: "Vermont",
  VA: "Virginia",
  WA: "Washington",
  WV: "West Virginia",
  WI: "Wisconsin",
  WY: "Wyoming",
};
export const US_STATE_NAMES = Object.values(US_STATES).sort((a, b) => a.localeCompare(b));

// Other ways people write the countries in the list.
const COUNTRY_ALIASES: Record<string, string> = {
  usa: UNITED_STATES,
  us: UNITED_STATES,
  "u.s.": UNITED_STATES,
  "u.s.a.": UNITED_STATES,
  "united states of america": UNITED_STATES,
  america: UNITED_STATES,
  fr: "France",
  cn: "China",
  prc: "China",
  pf: "French Polynesia",
  "polynésie française": "French Polynesia",
  "polynesie francaise": "French Polynesia",
  hk: "Hong Kong",
  fj: "Fiji",
  au: "Australia",
  br: "Brazil",
  brasil: "Brazil",
  pt: "Portugal",
};

// A country in its full name: "USA" becomes "United States", "france" becomes "France". Anything else is kept as typed.
export function normalizeCountry(value: string | null | undefined): string {
  const v = (value ?? "").trim();
  if (!v) return "";
  const key = v.toLowerCase();
  return COUNTRY_ALIASES[key] ?? COUNTRIES.find((c) => c.toLowerCase() === key) ?? v;
}

// A US state in its full name: "HI" and "hawaii" become "Hawaii". Anything else is kept as typed.
export function normalizeUsState(value: string | null | undefined): string {
  const v = (value ?? "").trim();
  if (!v) return "";
  return US_STATES[v.toUpperCase()] ?? US_STATE_NAMES.find((s) => s.toLowerCase() === v.toLowerCase()) ?? v;
}
