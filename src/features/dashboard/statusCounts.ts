import { ORDER_STATUSES } from "../../lib/constants";

// The order statuses on the Dashboard's flow, in the order an order moves through them,
// and the ones that sit beside the flow.
export const FLOW_STATUSES = ["received", "accepted", "in_production", "shipped"];
export const SIDE_STATUSES = Object.keys(ORDER_STATUSES).filter((s) => !FLOW_STATUSES.includes(s));
// The only ones a factory user's Dashboard shows.
export const FACTORY_FLOW_STATUSES = ["in_production", "shipped"];
// The ones a factory's own page shows (an order gets its factory once it's Ready for prod).
export const FACTORY_RECORD_STATUSES = ["accepted", "in_production", "shipped"];

