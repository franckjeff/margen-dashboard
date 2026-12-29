// Every read from the database, one file per area; pages import them all from here.
//
// Each table is fetched by its own query and cached under its own key (keys.ts), so a page only loads
// what it shows and a change only refetches what it touched (see INVALIDATES in mutations.ts).
// A record's own data (one order, its lines, its history, a record's notes) is cached under its table's key
// followed by the record, so refetching the table refetches it too.
// The database's access rules decide what each person gets: the same query returns only what they may see.
// A list that can grow past 1,000 rows, the most the database sends at once, is read with allRows (shared.ts).

export { keys } from "./keys";
export type { AthletePerson } from "./shared";
export * from "./accounts";
export * from "./athletes";
export * from "./clients";
export * from "./designs";
export * from "./items";
export * from "./menuCounts";
export * from "./notes";
export * from "./orders";
export * from "./social";
export * from "./work";
