import { render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { FactoryOrderFlow, OrderFlow, PRODUCTION_STEPS } from "./OrderFlow";
import { PRODUCTION_STATUSES } from "../../lib/constants";

const counts = vi.hoisted(() => ({
  order_statuses: { received: 3, accepted: 2, in_production: 5, shipped: 12, cancelled: 1 },
  production_statuses: { not_started: 1, sewing: 3, trimming: 1 },
}));
// A factory user's orders, as the database returns them: only their factory's.
const orders = vi.hoisted(() => [
  { order_status: "in_production", production_status: null, archived_at: null },
  { order_status: "in_production", production_status: "sewing", archived_at: null },
  { order_status: "in_production", production_status: "sewing", archived_at: null },
  { order_status: "in_production", production_status: "sewing", archived_at: "2026-11-01T00:00:00Z" },
  { order_status: "shipped", production_status: null, archived_at: null },
  { order_status: "accepted", production_status: null, archived_at: null },
  { order_status: "received", production_status: null, archived_at: null },
]);

vi.mock("../../data/queries", async (original) => ({
  ...(await original<typeof import("../../data/queries")>()),
  useDashboardCounts: () => ({ data: counts, isPending: false, isError: false }),
  useOrders: () => ({ data: orders, isPending: false, isError: false }),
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
  it("shows only In production and Shipped, counting the factory's orders that aren't archived", () => {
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
