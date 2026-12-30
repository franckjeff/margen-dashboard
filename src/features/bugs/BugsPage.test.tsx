import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes, useLocation, useParams } from "react-router";
import { ConfirmProvider } from "../../components/Confirm";
import { NoticeBar, NoticeProvider } from "../../components/Notice";
import { keys } from "../../data/keys";
import { resetUiState } from "../../lib/uiState";
import { BugsPage } from "./BugsPage";

vi.mock("../../auth/AuthProvider", () => ({ useSignedIn: () => ({ userId: "me", role: "admin" }) }));
vi.mock("./BugPictures", async (original) => ({ ...(await original<object>()), BugPictures: () => null }));
vi.mock("../notes/NotesSection", () => ({ NotesSection: () => null }));
vi.mock("../../components/RecordHistory", () => ({ RecordHistory: () => null }));

const bug = (id: string, number: number, title: string) => ({
  id, number, title, kind: "bug", status: "new", description: "It broke", expected: null, page: null, resolution: null, fixed_in: null,
  closed_at: null, reported_by: "me", reporter_name: "Me", reporter_role: "admin", app_version: "1.0.0", user_agent: null, screen: null,
  created_at: "2026-12-20T10:00:00Z", updated_at: "2026-12-20T10:00:00Z",
});
const ID = "0f0e0d0c-0000-4000-8000-000000000021";

function Shown() {
  return <BugsPage id={useParams().id} />;
}
const Where = () => <p data-testid="where">{useLocation().pathname}</p>;

function open(path: string) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } });
  client.setQueryData(keys.bugReports, [bug(ID, 21, "Save does nothing"), bug("other", 3, "Login page")]);
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[path]}>
        <NoticeProvider>
          <ConfirmProvider>
            <NoticeBar />
            <Where />
            <Routes>
              <Route path="/bugs" element={<Shown />} />
              <Route path="/bugs/:id" element={<Shown />} />
            </Routes>
          </ConfirmProvider>
        </NoticeProvider>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

beforeEach(() => resetUiState());

describe("Bug and suggestion numbers", () => {
  it("open a report by its number, with a link to copy", async () => {
    const user = userEvent.setup();
    open("/bugs/21");
    expect(screen.getByRole("heading", { name: /#21 Save does nothing/ })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Copy link" }));
    expect(await navigator.clipboard.readText()).toMatch(/#\/bugs\/21$/);
    expect(await screen.findByText("Copied the link to bug #21.")).toBeInTheDocument();
  });

  it("move an old long link to the short one", () => {
    open(`/bugs/${ID}`);
    expect(screen.getByRole("heading", { name: /#21 Save does nothing/ })).toBeInTheDocument();
    expect(screen.getByTestId("where")).toHaveTextContent("/bugs/21");
  });

  it("say so when there's no such report", () => {
    open("/bugs/99");
    expect(screen.queryByRole("heading", { name: /#/ })).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Bugs & suggestions/ })).toBeInTheDocument();
  });

  it("are in the list, and found by searching for one", async () => {
    const user = userEvent.setup();
    open("/bugs");
    expect(screen.getByRole("link", { name: "#3 Login page" })).toHaveAttribute("href", "/bugs/3");
    await user.type(screen.getByPlaceholderText("Search bugs and suggestions"), "#21");
    expect(screen.getByRole("link", { name: "#21 Save does nothing" })).toBeVisible();
    expect(screen.queryByRole("link", { name: "#3 Login page" })).not.toBeInTheDocument();
  });
});
