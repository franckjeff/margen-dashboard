import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import type { Role } from "../../lib/constants";
import { APP_VERSION, RELEASES } from "./releases";
import { WhatsNewPage } from "./WhatsNewPage";

let role: Role = "factory";
vi.mock("../../auth/AuthProvider", () => ({ useSignedIn: () => ({ role }) }));

const show = (as: Role) => {
  role = as;
  render(
    <MemoryRouter>
      <WhatsNewPage />
    </MemoryRouter>,
  );
};
const titles = () => screen.getAllByRole("listitem").map((li) => li.querySelector("strong")?.textContent?.replace(/\.$/, ""));

beforeEach(() => localStorage.clear());

describe("What's new", () => {
  it("shows factory users their own notes, with no way to switch", () => {
    show("factory");
    expect(screen.getByRole("heading", { name: new RegExp(`Version ${APP_VERSION}`) })).toBeInTheDocument();
    expect(titles()).toEqual(RELEASES[0].notes.factory.map((n) => n.title));
    expect(screen.queryByLabelText("Notes for")).not.toBeInTheDocument();
  });

  it("lets admins read the notes client users see", async () => {
    show("admin");
    expect(titles()).toEqual(RELEASES[0].notes.admin.map((n) => n.title));
    await userEvent.selectOptions(screen.getByLabelText("Notes for"), "client");
    expect(titles()).toEqual(RELEASES[0].notes.client.map((n) => n.title));
  });

  it("remembers in this browser that the newest notes were read", () => {
    show("client");
    expect(localStorage.getItem("whats-new-seen")).toBe(APP_VERSION);
  });
});
