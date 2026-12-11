import { render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { FactoryOrderFlow, OrderFlow, PRODUCTION_STEPS } from "./OrderFlow";
import { PRODUCTION_STATUSES } from "../../lib/constants";

const counts = vi.hoisted(() => ({
  order_statuses: { received: 3, accepted: 2, in_production: 5, shipped: 12, cancelled: 1 },
  production_statuses: { not_started: 1, sewing: 3, trimming: 1 },
}));
// A factory user's own orders, as the database counts them: only their factory's, archived ones aside.
const own = vi.hoisted(() => ({
  orders: 8,
  order_statuses: { in_production: 3, shipped: 1, accepted: 1, received: 1 },
  production_statuses: { not_started: 1, sewing: 2 },
}));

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
  it("shows each status with its count, opening the page that lists it", () => {
    render(
      <MemoryRouter>
        <OrderFlow />
      </MemoryRouter>,
    );
    expect(screen.getByTestId("flow-count-received")).toHaveTextContent("3");
    expect(screen.getByTestId("flow-count-shipped")).toHaveTextContent("12");
    expect(screen.getByTestId("flow-count-cancelled")).toHaveTextContent("1");
    expect(screen.getByTestId("flow-count-in_production").closest("a")).toHaveAttribute("href", "/production-orders");
    expect(screen.getByTestId("flow-count-cancelled").closest("a")).toHaveAttribute("href", "/archived-orders");
  });

  it("breaks In production down by production step, zero where none are", () => {
    render(
      <MemoryRouter>
        <OrderFlow />
      </MemoryRouter>,
    );
    const steps = within(screen.getByRole("list", { name: "In production by step" })).getAllByRole("listitem");
    expect(steps.map((s) => s.querySelector(".pipe-step-label")?.textContent)).toEqual(["Not started", ...Object.values(PRODUCTION_STATUSES)]);
    expect(screen.getByTestId("step-count-sewing")).toHaveTextContent("3");
    expect(screen.getByTestId("step-count-not_started")).toHaveTextContent("1");
    expect(screen.getByTestId("step-count-accepted")).toHaveTextContent("0");
  });

  it("lists every production step once", () => {
    expect(PRODUCTION_STEPS.map((s) => s.id)).toEqual(["not_started", ...Object.keys(PRODUCTION_STATUSES)]);
  });
});

describe("FactoryOrderFlow", () => {
  it("shows only In production and Shipped, from the factory's own counts", () => {
    as.factory = true;
    render(
      <MemoryRouter>
        <FactoryOrderFlow />
      </MemoryRouter>,
    );
    expect(screen.getAllByTestId(/^flow-count-/).map((el) => el.dataset.testid)).toEqual(["flow-count-in_production", "flow-count-shipped"]);
    expect(screen.getByTestId("flow-count-in_production")).toHaveTextContent("3");
    expect(screen.getByTestId("flow-count-shipped")).toHaveTextContent("1");
    expect(screen.getByTestId("step-count-not_started")).toHaveTextContent("1");
    expect(screen.getByTestId("step-count-sewing")).toHaveTextContent("2");
  });
});
