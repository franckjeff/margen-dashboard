type Person = { first_name: string; last_name: string };
// An order's linked organization, and the organization name it keeps once that organization is deleted.
type OrderWithOrganization = { organization: { name: string } | null; organization_name: string | null };
type Located = { state?: string | null; country?: string | null };
type Address = {
  address_line1: string | null;
  address_line2: string | null;
  city: string | null;
  state: string | null;
  postal_code: string | null;
  country: string | null;
};

// Trimmed: contacts made from a factory's old single contact name have an empty last name.
export const fullName = (p: Person) => `${p.first_name} ${p.last_name}`.trim();
export const place = (o: Located) => [o.state, o.country].filter(Boolean).join(", ");
export const contactLocation = (c: { city?: string | null; country?: string | null }) =>
  [c.city, c.country].filter(Boolean).join(", ");
// e.g. ["2909 Kalakaua Ave", "Honolulu, Hawaii 96815", "United States"]
export const addressLines = (c: Address) =>
  [
    c.address_line1,
    c.address_line2,
    [[c.city, c.state].filter(Boolean).join(", "), c.postal_code].filter(Boolean).join(" "),
    c.country,
  ].filter((line): line is string => Boolean(line));

// Whether a form has any part of an address filled in (address line 1 or 2, city or postal code: state and country
// alone aren't an address). prefix: "delivery_" for an order's.
export const hasAddressPart = (v: Record<string, string | null | undefined>, prefix = "") =>
  ["address_line1", "address_line2", "city", "postal_code"].some((f) => Boolean(v[prefix + f]?.trim()));

// "phone", "phone and city", "recipient, phone and city".
export const andList = (words: string[]) => (words.length > 1 ? `${words.slice(0, -1).join(", ")} and ${words.at(-1)}` : words.join(""));

// What an address in a form is missing, the same everywhere (organizations, order delivery, contacts, athletes):
// once any part of it is filled in (or always, when required), the recipient, phone, address line 1, city and country.
// recipient: the recipient's field, or null when the recipient is the person themselves (contacts, athletes).
export function addressMissing(
  v: Record<string, string | null | undefined>,
  { prefix = "", recipient, phone, required = false }: { prefix?: string; recipient: string | null; phone: string; required?: boolean },
) {
  if (!required && !hasAddressPart(v, prefix)) return [];
  const needed: [string | null, string][] = [
    [recipient, "recipient"],
    [phone, "phone"],
    [prefix + "address_line1", "address line 1"],
    [prefix + "city", "city"],
    [prefix + "country", "country"],
  ];
  return needed.filter(([field]) => field && !v[field]?.trim()).map(([, label]) => label);
}
export const addressMessage = (missing: string[]) => `An address needs its ${andList(missing)}: add ${missing.length > 1 ? "them" : "it"}.`;

export const byName = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name);
export const byPerson = (a: Person, b: Person) =>
  a.last_name.localeCompare(b.last_name) || a.first_name.localeCompare(b.first_name);

export const formatDate = (date: string) =>
  new Date(date).toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" });
// A calendar day stored as "YYYY-MM-DD", shown as that same day wherever the user is.
export const formatDay = (day: string) =>
  new Date(`${day}T00:00:00`).toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" });
// An event's days: "Oct 2 – 5, 2027", or just its day when it has no end date or ends the day it starts.
export const formatDays = (start: string, end?: string | null) =>
  end && end !== start
    ? new Intl.DateTimeFormat(undefined, { year: "numeric", month: "short", day: "numeric" }).formatRange(
        new Date(`${start}T00:00:00`),
        new Date(`${end}T00:00:00`),
      )
    : formatDay(start);
// How many days that is, the first and last included. Counted in UTC, where every day has 24 hours.
export const dayCount = (start: string, end?: string | null) =>
  end ? Math.round((Date.parse(`${end}T00:00:00Z`) - Date.parse(`${start}T00:00:00Z`)) / 86400000) + 1 : 1;
export const formatDateTime = (date: string) =>
  new Date(date).toLocaleString(undefined, { year: "numeric", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });

export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
export const dayOfYear = (date = new Date()) =>
  Math.floor((date.getTime() - new Date(date.getFullYear(), 0, 0).getTime()) / 86400000);

// The order's organization by name: the linked one's, or the name kept when it was deleted.
export const orderOrganizationName = (o: OrderWithOrganization) => o.organization?.name ?? o.organization_name ?? null;
