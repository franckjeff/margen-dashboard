import { keepPreviousData, useInfiniteQuery, useQuery } from "@tanstack/react-query";
import type { ListSort } from "../components/ListPage";
import { CONTACT_DETAIL_COLUMNS, type Role } from "../lib/constants";
import type { Tables } from "../lib/database.types";
import { byName, byPerson } from "../lib/format";
import { DbError, supabase, unwrap } from "../lib/supabase";
import { keys } from "./keys";
import { allRows, likeText } from "./shared";

// Organizations, contacts, factories and leads.

export type LinkedContact = Pick<Tables<"contacts">, "id" | "first_name" | "last_name" | "email" | "phone" | "whatsapp" | "address_line1" | "city" | "country"> & {
  is_default: boolean;
};
export type LinkedOrganization = Pick<Tables<"organizations">, "id" | "name" | "state" | "country"> & { is_default: boolean };
export type LinkedFactory = Pick<Tables<"factories">, "id" | "name" | "country"> & { is_default: boolean };

// The counts after each record's own columns are worked out by the database (see the list_summaries migration;
// organizations' counts come from organization_counts).
// onedrive_path is only read where it's used (the order's Files card).
export type Organization = Omit<Tables<"organizations">, "onedrive_path"> & {
  contacts: LinkedContact[];
  order_count: number;
  // Orders neither cancelled nor archived, and linked club accounts: either one stops a delete.
  open_order_count: number;
  account_count: number;
};

// athlete: the athlete this contact is, if any (an athlete has exactly one contact).
export type Contact = Tables<"contacts"> & { organizations: LinkedOrganization[]; factories: LinkedFactory[]; athlete: { id: string } | null };
export type Lead = Tables<"leads">;
export type Factory = Tables<"factories"> & { contacts: LinkedContact[]; order_count: number; open_order_count: number };

// A factory or club user's own contacts (see the emails_to_default_contacts migration).
export type MyContact = Omit<Tables<"contacts">, "created_at"> & { owner_id: string; is_default: boolean };
const LINKED_CONTACT = "id, first_name, last_name, email, phone, whatsapp, address_line1, city, country";

// Link rows to contacts, as organizations and factories embed them.
type ContactLinks = { is_default: boolean; contacts: Omit<LinkedContact, "is_default"> | null }[];

// Flattens link rows so each linked contact carries the link's is_default flag.
const flattenContacts = (links: ContactLinks): LinkedContact[] =>
  links
    .filter((l) => l.contacts)
    .map((l) => ({ ...l.contacts!, is_default: l.is_default }))
    .sort(byPerson);

export function useOrganizations() {
  return useQuery({
    queryKey: keys.organizations,
    queryFn: async (): Promise<Organization[]> => {
      // The organizations, and every organization's counts in one request: counting them one organization at a time
      // grows slow as orders are added (see the organization_counts migration).
      const [rows, counts] = await Promise.all([
        allRows((from, to) =>
          supabase
            .from("organizations")
            .select(`id, name, currency, recipient_name, recipient_phone, address_line1, address_line2, city, postal_code, state, country, ship_to_contact_id, created_at, organization_contacts(is_default, contacts(${LINKED_CONTACT}))`)
            .order("name")
            .order("id")
            .range(from, to),
        ),
        allRows((from, to) => supabase.rpc("organization_counts").order("organization_id").range(from, to)),
      ]);
      const countsOf = new Map(counts.map((c) => [c.organization_id, c]));
      return rows.map(({ organization_contacts: links, ...o }) => {
        const c = countsOf.get(o.id);
        return {
          ...o,
          contacts: flattenContacts(links as ContactLinks),
          order_count: c?.order_count ?? 0,
          open_order_count: c?.open_order_count ?? 0,
          account_count: c?.account_count ?? 0,
        } as Organization;
      });
    },
  });
}

// A contact's columns, with the organizations and factories they're with and whether they're an athlete.
const CONTACT_SELECT = `id, first_name, last_name, email, created_at, ${CONTACT_DETAIL_COLUMNS}, organization_contacts(is_default, organizations(id, name, state, country)), factory_contacts(is_default, factories(id, name, country)), athletes(id)`;

type ContactRow = Tables<"contacts"> & {
  organization_contacts: { is_default: boolean; organizations: Omit<LinkedOrganization, "is_default"> | null }[];
  factory_contacts: { is_default: boolean; factories: Omit<LinkedFactory, "is_default"> | null }[];
  athletes: { id: string }[] | { id: string } | null;
};

const toContact = ({ organization_contacts: orgLinks, factory_contacts: factoryLinks, athletes, ...c }: ContactRow): Contact => ({
  ...c,
  athlete: (Array.isArray(athletes) ? athletes[0] : athletes) ?? null,
  organizations: orgLinks
    .filter((l) => l.organizations)
    .map((l) => ({ ...l.organizations!, is_default: l.is_default }))
    .sort(byName),
  factories: factoryLinks
    .filter((l) => l.factories)
    .map((l) => ({ ...l.factories!, is_default: l.is_default }))
    .sort(byName),
});

// Every contact the signed-in person can see. For pickers (adding someone already in the Dashboard); the Contacts
// list itself uses useContactList, which loads a page at a time.
export function useContacts() {
  return useQuery({
    queryKey: keys.contacts,
    queryFn: async (): Promise<Contact[]> =>
      ((await allRows((from, to) => supabase.from("contacts").select(CONTACT_SELECT).order("last_name").order("first_name").order("id").range(from, to))) as unknown as ContactRow[]).map(toContact),
  });
}

// One contact, for their own page.
export function useContact(id: string) {
  return useQuery({
    queryKey: [...keys.contacts, "one", id],
    queryFn: async (): Promise<Contact | null> => {
      const row = unwrap(await supabase.from("contacts").select(CONTACT_SELECT).eq("id", id).maybeSingle()) as unknown as ContactRow | null;
      return row ? toContact(row) : null;
    },
  });
}

// What the Contacts list is narrowed to. linked: "" any, "none" nothing, or "organization", "factory", "athlete".
export type ContactFilter = { country: string; state: string; linked: string };

const CONTACT_SORTS = {
  first_name: "sort_first_name",
  last_name: "sort_last_name",
  email: "sort_email",
  location: "sort_location",
  linked: "sort_linked",
} as const;
const CONTACT_LIST_PAGE = 100;

// No place: the contacts with none.
export const NO_PLACE = "-";

// The Contacts list, filtered, searched and sorted by the database, 100 at a time (fetchNextPage for more). Unless a
// column is chosen it's by country (A to Z, none last), then first name. Asks for nothing until `enabled`: the page
// starts empty until a filter or search is chosen, so it stays quick with thousands of contacts.
export function useContactList(filter: ContactFilter, search: string, sort: ListSort, enabled: boolean) {
  const column: string | undefined = CONTACT_SORTS[sort.column as keyof typeof CONTACT_SORTS];
  return useInfiniteQuery({
    queryKey: [...keys.contacts, "list", filter, search, sort],
    enabled,
    initialPageParam: 0,
    placeholderData: keepPreviousData,
    queryFn: async ({ pageParam }): Promise<{ contacts: Contact[]; total: number }> => {
      let query = supabase.from("contact_list").select(CONTACT_SELECT, pageParam ? undefined : { count: "exact" });
      if (filter.country === NO_PLACE) query = query.is("sort_country", null);
      else if (filter.country) query = query.eq("country", filter.country);
      if (filter.state === NO_PLACE) query = query.or("state.is.null,state.eq.");
      else if (filter.state) query = query.eq("state", filter.state);
      if (filter.linked === "none") query = query.eq("has_organization", false).eq("has_factory", false).eq("is_athlete", false);
      if (filter.linked === "organization") query = query.eq("has_organization", true);
      if (filter.linked === "factory") query = query.eq("has_factory", true);
      if (filter.linked === "athlete") query = query.eq("is_athlete", true);
      if (search) query = query.ilike("search_text", likeText(search));
      if (column) query = query.order(column, { ascending: !sort.descending, nullsFirst: false });
      const { data, count, error } = await query
        .order("sort_country", { ascending: true, nullsFirst: false })
        .order("sort_first_name")
        .order("sort_last_name")
        .order("id")
        .range(pageParam, pageParam + CONTACT_LIST_PAGE - 1)
        .overrideTypes<ContactRow[], { merge: false }>();
      if (error) throw new DbError(error);
      return { contacts: data.map(toContact), total: count ?? 0 };
    },
    getNextPageParam: (last, pages) => {
      const loaded = pages.reduce((n, page) => n + page.contacts.length, 0);
      return last.contacts.length === CONTACT_LIST_PAGE && loaded < pages[0].total ? loaded : null;
    },
  });
}

// The countries, and states within them, that contacts have, with how many: the Contacts list's filters.
export function useContactPlaces() {
  return useQuery({
    queryKey: [...keys.contacts, "places"],
    queryFn: async () => unwrap(await supabase.rpc("contact_places")),
  });
}

// Newest leads first.
export function useLeads(enabled = true) {
  return useQuery({
    enabled,
    queryKey: keys.leads,
    queryFn: async (): Promise<Lead[]> =>
      allRows((from, to) => supabase.from("leads").select("*").order("created_at", { ascending: false }).order("id").range(from, to)),
  });
}

export function useFactories() {
  return useQuery({
    queryKey: keys.factories,
    queryFn: async (): Promise<Factory[]> => {
      const rows = unwrap(
        await supabase
          .from("factories")
          .select(`id, name, country, description, order_document, created_at, recipient_name, recipient_phone, address_line1, address_line2, city, state, postal_code, factory_contacts(is_default, contacts(${LINKED_CONTACT})), order_count:factory_order_count, open_order_count:factory_open_order_count`)
          .order("name")
          .overrideTypes<(Omit<Factory, "contacts"> & { factory_contacts: ContactLinks })[], { merge: false }>(),
      );
      return rows.map(({ factory_contacts: links, ...f }) => ({ ...f, contacts: flattenContacts(links) }));
    },
  });
}

// The contacts of the signed-in factory user's factory, or club user's organization.
// The database only returns their own links.
export function useMyContacts(role: Role) {
  return useQuery({
    queryKey: keys.myContacts,
    queryFn: async (): Promise<MyContact[]> => {
      const contact = `contacts(id, first_name, last_name, email, ${CONTACT_DETAIL_COLUMNS})`;
      const links = (
        role === "factory"
          ? unwrap(await supabase.from("factory_contacts").select(`owner_id:factory_id, is_default, ${contact}`))
          : unwrap(await supabase.from("organization_contacts").select(`owner_id:organization_id, is_default, ${contact}`))
      ) as unknown as { owner_id: string; is_default: boolean; contacts: Omit<MyContact, "is_default" | "owner_id"> | null }[];
      return links
        .filter((l) => l.contacts)
        .map((l) => ({ ...l.contacts!, owner_id: l.owner_id, is_default: l.is_default }))
        .sort(byPerson);
    },
  });
}
