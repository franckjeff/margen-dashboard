import type { PostgrestError } from "@supabase/supabase-js";
import { ORDER_LISTS, type OrderList } from "../lib/constants";
import type { Tables } from "../lib/database.types";
import { unwrap } from "../lib/supabase";

// Pieces several of the data files use; pages don't.

// The most rows the database sends at once.
export const MOST_ROWS = 1000;

// Every row of a list, however long, asked for 1,000 at a time. `page` builds the query for rows from..to; its order must
// never leave two rows tied (end with the id), or a row could be missed between one page and the next.
export async function allRows<T>(page: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: PostgrestError | null }>): Promise<T[]> {
  const rows: T[] = [];
  for (;;) {
    const next = unwrap(await page(rows.length, rows.length + MOST_ROWS - 1));
    rows.push(...next);
    if (next.length < MOST_ROWS) return rows;
  }
}

// An athlete is a person, whose name, email, phone and address are their contact's (see the athletes_as_contacts
// migration). The app reads them as the athlete's own.
export const ATHLETE_PERSON = "first_name, last_name, email, phone, whatsapp, address_line1, address_line2, city, postal_code, state, country";

export type AthletePerson = Pick<
  Tables<"contacts">,
  "first_name" | "last_name" | "email" | "phone" | "whatsapp" | "address_line1" | "address_line2" | "city" | "postal_code" | "state" | "country"
>;

const NO_PERSON: AthletePerson = {
  first_name: "", last_name: "", email: null, phone: null, whatsapp: false, address_line1: null, address_line2: null, city: null, postal_code: null, state: null, country: null,
};

export function withPerson<T extends object>({ contact, ...rest }: T & { contact: Partial<AthletePerson> | null }) {
  return { ...rest, ...NO_PERSON, ...contact };
}

// The orders a list shows: the order page's statuses, archived orders aside; or, on Archived, cancelled
// orders and archived ones. Must match orderListOf in constants.ts. A filter for .or().
export const orderListFilter = (list: OrderList | "archived-orders") =>
  list === "archived-orders" ? "archived_at.not.is.null,order_status.eq.cancelled" : `and(archived_at.is.null,order_status.in.(${ORDER_LISTS[list].join(",")}))`;

// For ilike: the text typed, matched as it is (% and _ aren't wildcards).
export const likeText = (text: string) => `%${text.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
