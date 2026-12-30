import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import type { Order } from "../../data/queries";
import { ORDER_STEPS } from "../../lib/statusFlow";
import { CurrentOrders, orderState } from "./CurrentOrders";

const at = (order_status: string, estimated_ship_date: string | null = null) => ({ order_status, estimated_ship_date });

describe("Current orders", () => {
  it("say what each waits for, in amber for whoever has to act", () => {
    expect(orderState(at("factory_accepted"), "admin")).toMatchObject({ next: "Waiting for its artwork to be approved", waits: true });
    expect(orderState(at("factory_accepted"), "factory").waits).toBe(false);
    expect(orderState(at("artwork_approved"), "factory")).toMatchObject({ next: "Ready for you to start production", waits: true });
    expect(orderState(at("in_production"), "factory")).toMatchObject({ next: "Add its estimated shipping date", waits: true });
    expect(orderState(at("in_production", "2027-01-20"), "factory").waits).toBe(false);
  });

  it("never tell a club about the factory, its files or MARGEN's approvals", () => {
    for (const status of ORDER_STEPS) {
      const { label, next } = orderState(at(status), "club");
      expect(["Received", "In production", "Shipped"]).toContain(label);
      expect(next).not.toMatch(/factory|artwork|job sheet|approved/i);
    }
  });

  it("show a club three steps", () => {
    const order = { id: "o1", margen_order_id: "2026_1_CLUB", ...at("factory_accepted") } as Order;
    const { container } = render(<CurrentOrders orders={[order]} about={() => null} reader="club" />, { wrapper: MemoryRouter });
    expect(screen.getByRole("link", { name: "2026_1_CLUB" })).toHaveAttribute("href", "/customs/o1");
    expect(container.querySelectorAll(".step-bar span")).toHaveLength(3);
    expect(container.querySelectorAll(".step-bar .done")).toHaveLength(1);
  });
});
