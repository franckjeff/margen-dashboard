import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import type { Role } from "../../lib/constants";
import { APP_VERSION, RELEASES, releasesFor } from "./releases";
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
// The note titles of the newest version shown.
const titles = () =>
  within(screen.getAllByRole("region")[0])
    .getAllByRole("listitem")
    .map((li) => li.querySelector("strong")?.textContent?.replace(/\.$/, ""));

beforeEach(() => localStorage.clear());

describe("What's new", () => {
  it("shows factory users their own notes, with no way to switch", () => {
    show("factory");
    // The newest version with notes for them, which isn't always the newest version.
    const newest = releasesFor("factory")[0];
    expect(screen.getAllByRole("heading", { level: 2 })[0]).toHaveTextContent(`Version ${newest.version}`);
    expect(titles()).toEqual(newest.notes.factory.map((n) => n.title));
    expect(screen.queryByLabelText("Notes for")).not.toBeInTheDocument();
  });

  it("lets admins read the notes client users see", async () => {
    show("admin");
    expect(titles()).toEqual(RELEASES[0].notes.admin.map((n) => n.title));
    await userEvent.selectOptions(screen.getByLabelText("Notes for"), "client");
    expect(titles()).toEqual(releasesFor("client")[0].notes.client.map((n) => n.title));
    await userEvent.selectOptions(screen.getByLabelText("Notes for"), "marketing");
    expect(titles()).toEqual(releasesFor("marketing")[0].notes.marketing!.map((n) => n.title));
  });

  it("shows Marketing users only the versions with notes for them", () => {
    show("marketing");
    const versions = releasesFor("marketing").map((r) => r.version);
    expect(screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent?.match(/Version (\S+)/)?.[1])).toEqual(versions);
    expect(screen.queryByLabelText("Notes for")).not.toBeInTheDocument();
  });

  it("tells Dealer, Athlete and Designer users there are no notes for them yet", () => {
    show("dealer");
    expect(screen.getByText("There are no release notes for your account yet.")).toBeInTheDocument();
  });

  it("lists every version with notes for the reader, newest first", () => {
    show("client");
    const versions = RELEASES.filter((r) => r.notes.client.length).map((r) => r.version);
    expect(screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent?.match(/Version (\S+)/)?.[1])).toEqual(versions);
  });

  it("remembers in this browser that the newest notes were read", () => {
    show("client");
    expect(localStorage.getItem("whats-new-seen")).toBe(APP_VERSION);
  });
});
