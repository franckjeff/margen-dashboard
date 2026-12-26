import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import type { Role } from "../../lib/constants";
import { CLUB_STATUSES, ORDER_STATUSES } from "../../lib/constants";
import { GuidePage } from "./GuidePage";
import { ORDER_STATUS_MEANINGS } from "./guideText";

let role: Role = "factory";
vi.mock("../../auth/AuthProvider", () => ({ useSignedIn: () => ({ role }) }));
// The badges use the built-in colors here.
vi.mock("../../data/queries", async (original) => ({
  ...(await original<typeof import("../../data/queries")>()),
  useStatusColors: () => ({ data: {} }),
}));

const renderGuide = (as: Role) => {
  role = as;
  render(
    <MemoryRouter>
      <GuidePage />
    </MemoryRouter>,
  );
};
const contents = () => screen.getAllByRole("listitem").filter((li) => li.closest(".guide-toc")).map((li) => li.textContent);

describe("User guide", () => {
  it("explains every order status to each audience that sees it", () => {
    const all = Object.keys(ORDER_STATUSES);
    expect(Object.keys(ORDER_STATUS_MEANINGS.admin)).toEqual(all);
    expect(Object.keys(ORDER_STATUS_MEANINGS.factory)).toEqual(all.filter((s) => s !== "new"));
    expect(Object.keys(ORDER_STATUS_MEANINGS.club)).toEqual(Object.keys(CLUB_STATUSES));
  });

  it("shows factory users only the factory guide", () => {
    renderGuide("factory");
    expect(contents()).toContain("Good habits");
    expect(contents()).not.toContain("Placing a new order");
    expect(screen.getByText("Your steps")).toBeInTheDocument();
    expect(screen.queryByLabelText("Guide for")).not.toBeInTheDocument();
  });

  it("shows club users only the club guide", () => {
    renderGuide("club");
    expect(contents()).toContain("Placing a new order");
    expect(contents()).not.toContain("Good habits");
    expect(screen.getByText(/goes through three steps/)).toBeInTheDocument();
    expect(screen.queryByText(/fill in or correct any of the four fields/)).not.toBeInTheDocument();
    expect(screen.queryByText(/factory order ID/i)).not.toBeInTheDocument();
  });

  it("shows admins their own guide first", () => {
    renderGuide("admin");
    expect(contents()).toContain("Users and access");
    expect(contents()).toContain("Emails");
    expect(contents()).not.toContain("Good habits");
    // The admin guide isn't introduced as another audience's view.
    expect(screen.queryByText(/You're reading the guide as/)).not.toBeInTheDocument();
  });

  it("lets admins switch between the three guides", async () => {
    renderGuide("admin");
    await userEvent.selectOptions(screen.getByLabelText("Guide for"), "factory");
    expect(contents()).toContain("Good habits");
    await userEvent.selectOptions(screen.getByLabelText("Guide for"), "club");
    expect(contents()).toContain("Placing a new order");
    expect(contents()).not.toContain("Good habits");
  });
});
