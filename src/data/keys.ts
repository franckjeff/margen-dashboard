import type { OrderList } from "../lib/constants";
import type { HistorySubject, NoteSubject } from "./notes";
import type { OrderMatch, OrderSort } from "./orders";

// The key each query's data is cached under. See queries.ts.

export const keys = {
  profile: (userId: string) => ["profile", userId] as const,
  // Under the profile's key, so saving the profile refreshes it too.
  dashboardLayout: (userId: string) => ["profile", userId, "dashboardLayout"] as const,
  organizations: ["organizations"] as const,
  contacts: ["contacts"] as const,
  athletes: ["athletes"] as const,
  leads: ["leads"] as const,
  orders: ["orders"] as const,
  order: (id: string) => ["orders", id] as const,
  ordersOf: (column: "organization_id" | "factory_id", id: string, openOnly = false) => ["orders", column, id, openOnly] as const,
  orderList: (list: OrderList | "archived-orders", search: string, sort: OrderSort, factoryId = "") =>
    ["orders", "list", list, search, sort.column, sort.descending, factoryId] as const,
  openOrders: ["orders", "open"] as const,
  currentOrders: ["orders", "current"] as const,
  ordersForDesigns: ["orders", "open", "designs"] as const,
  reportCount: (match: OrderMatch) => ["orders", "report", match] as const,
  orderIdSuggestions: (text: string) => ["orders", "idSuggestions", text] as const,
  // Under the orders' key, so any order change refreshes them.
  myOrderCounts: ["orders", "myCounts"] as const,
  factoryOrderCounts: (factoryId: string) => ["orders", "factoryCounts", factoryId] as const,
  orderEvents: ["orderEvents"] as const,
  orderHistory: (orderId: string) => ["orderEvents", orderId] as const,
  athleteEvents: ["athleteEvents"] as const,
  events: ["events"] as const,
  social: ["social"] as const,
  calls: ["calls"] as const,
  // Under the calls' key, so adding someone to a call refreshes who can be found too.
  contactDirectory: ["calls", "directory"] as const,
  callLinkOwners: ["calls", "owners"] as const,
  eventAthletes: ["events", "athletes"] as const,
  athleteHistory: (athleteId: string) => ["athleteEvents", athleteId] as const,
  recordEvents: ["recordEvents"] as const,
  recordHistory: (column: HistorySubject, id: string) => ["recordEvents", column, id] as const,
  items: ["items"] as const,
  // Under the items' key, so changing an item's style refreshes the order form too.
  orderEntryItems: ["items", "orderEntry"] as const,
  catalog: ["items", "catalog"] as const,
  prices: ["prices"] as const,
  // Under prices, so every price change refreshes it.
  priceHistory: ["prices", "history"] as const,
  // Under prices, so a change to the add-ons refreshes their names too.
  addonNames: ["prices", "addon-names"] as const,
  factories: ["factories"] as const,
  orderItems: ["orderItems"] as const,
  orderLines: (orderId: string) => ["orderItems", orderId] as const,
  notes: ["notes"] as const,
  notesAbout: (column: NoteSubject, id: string) => ["notes", column, id] as const,
  // Under the notes' key, so a new note shows on the Dashboard too.
  dashboardNotes: ["notes", "dashboard"] as const,
  // Under the notes' key, so a new note refreshes them.
  myMentions: ["notes", "mentions"] as const,
  mentionable: (column: string, id: string, adminsOnly: boolean) => ["mentionable", column, id, adminsOnly] as const,
  scrapbook: ["scrapbook"] as const,
  orderRequests: ["orderRequests"] as const,
  orderPrices: ["orderPrices"] as const,
  orderPrice: (orderId: string) => ["orderPrices", orderId] as const,
  appErrors: ["appErrors"] as const,
  emails: ["emails"] as const,
  emailSettings: ["emailSettings"] as const,
  myContacts: ["myContacts"] as const,
  users: ["users"] as const,
  // Messages for people, from the Users list (all of them, for admins), and the signed-in person's own.
  userMessages: ["userMessages"] as const,
  myMessage: (userId: string) => ["myMessage", userId] as const,
  statusColors: ["statusColors"] as const,
  tasks: ["tasks"] as const,
  labels: ["labels"] as const,
  designLocations: ["designLocations"] as const,
  designs: ["designs"] as const,
  versionsInReview: ["designs", "inReview"] as const,
  // A design task's folder, versions and reviews, and what's in each of its folders.
  design: (taskId: string) => ["designs", taskId] as const,
  designReviews: (taskId: string) => ["designs", taskId, "reviews"] as const,
  designSends: (taskId: string) => ["designs", taskId, "sends"] as const,
  designFolder: (taskId: string, folderId: string) => ["designs", taskId, "folder", folderId] as const,
  // Under the projects key: a project's orders refresh with it.
  projects: ["projects"] as const,
  projectPeople: ["projects", "people"] as const,
  availability: ["availability"] as const,
  meetings: ["meetings"] as const,
  bugReports: ["bugReports"] as const,
  // Under the reports key, so a change to a report refreshes them too.
  bugErrors: (bugId: string) => ["bugReports", bugId, "errors"] as const,
};
