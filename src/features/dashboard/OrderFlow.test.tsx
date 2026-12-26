import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { FactoryOrderFlow, OrderFlow } from "./OrderFlow";

const counts = vi.hoisted(() => ({
  order_statuses: { new: 3, sent_to_factory: 2, in_production: 5, shipped: 12, cancelled: 1 },
}));
// A factory user's own orders, as the database counts them: only their factory's, archived ones aside.
const own = vi.hoisted(() => ({ orders: 5, order_statuses: { sent_to_factory: 1, in_production: 3, shipped: 1 } }));

// Whose counts the database returns: an admin's (every order) or a factory user's (their own).
const as = vi.hoisted(() => ({ factory: false }));
beforeEach(() => {
  as.factory = false;
});

vi.mock("../../data/queries", async (original) => ({
  ...(await original<typeof import("../../data/queries")>()),
  useMyOrderCounts: () => ({ data: as.factory ? own : counts, isPending: false, isError: false }),
  useStatusColors: () => ({ data: {} }),
}));

describe("OrderFlow", () => {
  it("shows each status with its count, zero where there are none, opening the page that lists it", () => {
    render(
      <MemoryRouter>
        <OrderFlow />
      </MemoryRouter>,
    );
    expect(screen.getByTestId("flow-count-new")).toHaveTextContent("3");
    expect(screen.getByTestId("flow-count-factory_accepted")).toHaveTextContent("0");
    expect(screen.getByTestId("flow-count-shipped")).toHaveTextContent("12");
    expect(screen.getByTestId("flow-count-new").closest("a")).toHaveAttribute("href", "/customs");
    expect(screen.getByTestId("flow-count-sent_to_factory").closest("a")).toHaveAttribute("href", "/production-orders");
    expect(screen.getByTestId("flow-count-in_production").closest("a")).toHaveAttribute("href", "/production-orders");
    expect(screen.getByTestId("flow-count-cancelled").closest("a")).toHaveAttribute("href", "/archived-orders");
  });
});

describe("FactoryOrderFlow", () => {
  it("starts at Sent to factory, from the factory's own counts", () => {
    as.factory = true;
    render(
      <MemoryRouter>
        <FactoryOrderFlow />
      </MemoryRouter>,
    );
    expect(screen.getAllByTestId(/^flow-count-/).map((el) => el.dataset.testid)).toEqual([
      "flow-count-sent_to_factory",
      "flow-count-factory_accepted",
      "flow-count-artwork_approved",
      "flow-count-in_production",
      "flow-count-shipped",
    ]);
    expect(screen.getByTestId("flow-count-in_production")).toHaveTextContent("3");
  });
});
