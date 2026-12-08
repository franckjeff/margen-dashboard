import { render, screen } from "@testing-library/react";
import type { RecordEvent } from "../data/queries";
import { RecordHistory, recordHistoryValue } from "./RecordHistory";

let events: RecordEvent[] = [];
vi.mock("../data/queries", async (original) => ({
  ...(await original<typeof import("../data/queries")>()),
  useRecordHistory: () => ({ data: events, isPending: false }),
}));

describe("Record history", () => {
  it("reads values the way the record's page shows them", () => {
    expect(recordHistoryValue("task_id", "status", "in_progress")).toBe("In progress");
    expect(recordHistoryValue("bug_report_id", "status", "waiting")).toBe("Waiting for reply");
    expect(recordHistoryValue("task_id", "due_date", null)).toBe("None");
  });

  it("lists each change with who made it", () => {
    events = [
      {
        id: "e2",
        action: "updated",
        changed_at: "2026-12-08T10:00:00Z",
        changed_by_name: "Franck Tetard",
        author: null,
        changes: { status: { from: "todo", to: "in_progress" }, assignee: { from: "Test Factory", to: "Franck Tetard" }, description: {} },
      },
      { id: "e1", action: "created", changed_at: "2026-12-07T10:00:00Z", changed_by_name: null, author: null, changes: { status: { to: "todo" } } },
    ];
    render(<RecordHistory column="task_id" id="t1" />);
    expect(screen.getByText("Changed")).toBeInTheDocument();
    expect(screen.getByText("In progress")).toBeInTheDocument();
    expect(screen.getByText("Assigned to:").parentElement).toHaveTextContent("Assigned to: Test Factory → Franck Tetard");
    expect(screen.getByText("Description:").parentElement).toHaveTextContent("Description: changed");
    expect(screen.getByText("System")).toBeInTheDocument();
    expect(screen.getByText(/Added as/)).toHaveTextContent("Added as To do");
  });

  it("says when nothing is recorded yet", () => {
    events = [];
    render(<RecordHistory column="lead_id" id="l1" />);
    expect(screen.getByText("No changes recorded yet.")).toBeInTheDocument();
  });
});
