import { render, screen, within } from "@testing-library/react";
import { ORDER_STATUSES } from "../../lib/constants";
import { StatusFlow } from "./StatusFlow";

// The badges use the built-in colors here.
vi.mock("../../data/queries", async (original) => ({
  ...(await original<typeof import("../../data/queries")>()),
  useStatusColors: () => ({ data: {} }),
}));

describe("StatusFlow", () => {
  it("shows every status, with who sets it and what's added", () => {
    render(<StatusFlow audience="admin" />);
    const flow = screen.getByRole("figure");
    for (const label of Object.values(ORDER_STATUSES)) expect(within(flow).getByText(label)).toBeInTheDocument();
    expect(within(flow).getAllByText("Factory")).toHaveLength(2);
    expect(within(flow).getAllByText("Factory, then MARGEN")).toHaveLength(2);
    expect(within(flow).getByText(/shipping method and tracker/)).toBeInTheDocument();
  });

  it("speaks to factory users about their own steps", () => {
    render(<StatusFlow audience="factory" />);
    expect(screen.getAllByText("You")).toHaveLength(2);
    expect(screen.getAllByText("You, then MARGEN")).toHaveLength(2);
    expect(screen.getByText("You add your artwork, and MARGEN approves it")).toBeInTheDocument();
  });

  it("shows clubs their three steps only", () => {
    render(<StatusFlow audience="club" />);
    expect(screen.getAllByText(/^(Received|In production|Shipped)$/)).toHaveLength(3);
    expect(screen.queryByText("Sent to factory")).not.toBeInTheDocument();
    expect(screen.queryByText("Artwork approved")).not.toBeInTheDocument();
  });
});
