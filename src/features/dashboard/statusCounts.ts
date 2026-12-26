import { ORDER_STATUSES } from "../../lib/constants";
import { ORDER_STEPS } from "../../lib/statusFlow";

// The order statuses on the Dashboard's flow, in the order an order moves through them,
// and the ones that sit beside the flow.
export const FLOW_STATUSES = ORDER_STEPS;
export const SIDE_STATUSES = Object.keys(ORDER_STATUSES).filter((s) => !FLOW_STATUSES.includes(s));
// The ones a factory has: an order gets its factory when it's sent to it.
export const FACTORY_FLOW_STATUSES = ORDER_STEPS.filter((s) => s !== "new");
