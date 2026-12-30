import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { keys } from "../../data/keys";
import { OrderTasks } from "./OrderTasks";

vi.mock("../../auth/AuthProvider", () => ({ useSignedIn: () => ({ userId: "me", role: "admin" }) }));

const task = (id: string, number: number, title: string, status: string, order_id: string | null, more: object = {}) => ({
  id, number, title, status, order_id, due_date: null, assignee_id: null, assignee: null, assignee_name: null, labels: [], design: null, ...more,
});

function show(tasks: object[]) {
  const client = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity } } });
  client.setQueryData(keys.tasks, tasks);
  client.setQueryData(keys.labels, []);
  client.setQueryData(keys.versionsInReview, new Map([["d", "V1"]]));
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <OrderTasks orderId="o1" />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe("An order's tasks", () => {
  it("lists only the order's, the open ones first, with who has each and its status", () => {
    show([
      task("a", 1, "Finished one", "done", "o1"),
      task("b", 2, "Another order's", "todo", "o2"),
      task("c", 3, "No order", "todo", null),
      task("d", 4, "Draw the jersey", "in_progress", "o1", { assignee_id: "p", assignee: { first_name: "Dee", last_name: "Signer", email: "d@x.test" }, design: { state: "in_review" } }),
    ]);
    expect(screen.getAllByRole("listitem").map((li) => li.querySelector("a")!.textContent)).toEqual(["Draw the jersey", "Finished one"]);
    expect(screen.getByRole("link", { name: "Draw the jersey" })).toHaveAttribute("href", "/tasks/4");
    expect(screen.getByText("Dee Signer")).toBeInTheDocument();
    expect(screen.getByText("V1 in review")).toBeInTheDocument();
    expect(screen.getByText("Nobody yet")).toBeInTheDocument();
    // The count is of what's still open.
    expect(screen.getByRole("heading", { name: /Tasks/ })).toHaveTextContent("1");
  });

  it("says how to add one when there are none", () => {
    show([task("b", 2, "Another order's", "todo", "o2")]);
    expect(screen.getByText(/No tasks about this order/)).toBeInTheDocument();
  });
});
