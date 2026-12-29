import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { NoticeBar, NoticeProvider } from "../components/Notice";
import { useSaveRecord } from "./mutations";

function Save({ problem }: { problem: string }) {
  const save = useSaveRecord("tasks", async () => "t1");
  return <button onClick={() => save.mutate({ row: {}, label: '"Kit"', after: async () => problem })}>Save</button>;
}
const show = (problem: string) =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <NoticeProvider>
        <NoticeBar />
        <MemoryRouter>
          <Save problem={problem} />
        </MemoryRouter>
      </NoticeProvider>
    </QueryClientProvider>,
  );

describe("saving a record and what goes with it", () => {
  it("says what couldn't be saved, not only that the record was added", async () => {
    show("But its design folder isn't set: no.");
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    const notice = await screen.findByText('Added "Kit". But its design folder isn\'t set: no.');
    expect(notice.closest(".notice")).toHaveClass("error");
  });
  it("says it was added when all went well", async () => {
    show("");
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    expect((await screen.findByText('Added "Kit".')).closest(".notice")).toHaveClass("success");
  });
});
