import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Link, MemoryRouter, Navigate, Route, Routes } from "react-router";
import { NoticeBar, NoticeProvider, useNoticeNavigation } from "../components/Notice";
import { useSaveRecord } from "./mutations";

function Save({ problem }: { problem: string }) {
  const save = useSaveRecord("tasks", async () => "t1");
  return <button onClick={() => save.mutate({ row: {}, label: '"Kit"', after: async () => problem })}>Save</button>;
}
// As in the app: a task's page by its id moves on to the one by its number.
function Pages({ problem }: { problem: string }) {
  useNoticeNavigation();
  return (
    <Routes>
      <Route path="/" element={<Save problem={problem} />} />
      <Route path="/tasks/t1" element={<Navigate to="/tasks/42" replace />} />
      <Route path="/tasks/42" element={<Link to="/events">Task 42</Link>} />
      <Route path="/events" element="Events" />
    </Routes>
  );
}
const show = (problem: string) =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <NoticeProvider>
        <NoticeBar />
        <MemoryRouter>
          <Pages problem={problem} />
        </MemoryRouter>
      </NoticeProvider>
    </QueryClientProvider>,
  );

describe("saving a record and what goes with it", () => {
  it("says what couldn't be saved, not only that the record was added", async () => {
    show("But its design folder isn't set: no.");
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    const page = await screen.findByRole("link", { name: "Task 42" });
    const said = 'Added "Kit". But its design folder isn\'t set: no.';
    expect(screen.getByText(said).closest(".notice")).toHaveClass("error");
    await userEvent.click(page);
    expect(await screen.findByText("Events")).toBeInTheDocument();
    expect(screen.queryByText(said)).toBeNull();
  });
  it("says it was added when all went well", async () => {
    show("");
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    expect((await screen.findByText('Added "Kit".')).closest(".notice")).toHaveClass("success");
  });
});
