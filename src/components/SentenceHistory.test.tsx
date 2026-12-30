import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { RecordEvent } from "../data/queries";
import { recordHistoryValue } from "./recordHistoryValue";
import { SentenceHistory } from "./SentenceHistory";

let events: RecordEvent[] = [];
vi.mock("../data/queries", async (original) => ({
  ...(await original<typeof import("../data/queries")>()),
  useRecordHistory: () => ({ data: events, isPending: false }),
}));
const at = (id: string, over: Partial<RecordEvent>): RecordEvent => ({ id, action: "updated", changed_at: "2026-12-08T10:00:00Z", changed_by_name: "Franck Tetard", author: null, changes: {}, ...over });
const show = () => render(<SentenceHistory column="lead_id" id="l1" fields={{ email: "Email", source: "Source" }} sentence={(e) => (e.action === "created" ? "added it" : "changed it")} />);

describe("History", () => {
  it("reads values the way the record's page shows them", () => {
    expect(recordHistoryValue("task_id", "status", "in_progress")).toBe("In progress");
    expect(recordHistoryValue("bug_report_id", "status", "waiting")).toBe("Waiting for reply");
    expect(recordHistoryValue("task_id", "due_date", null)).toBe("None");
  });

  it("says who did what, with the changes under it", () => {
    events = [at("e2", { changes: { email: { from: null, to: "a@b.co" }, source: {} } }), at("e1", { action: "created", changed_by_name: null })];
    show();
    expect(screen.getByText("Franck Tetard").parentElement).toHaveTextContent("Franck Tetard changed it");
    expect(screen.getByText("Email:").parentElement).toHaveTextContent("Email: None → a@b.co");
    expect(screen.getByText("Source:").parentElement).toHaveTextContent("Source: changed");
    expect(screen.getByText("System").parentElement).toHaveTextContent("System added it");
  });

  it("shows the latest six, then all of them", async () => {
    events = Array.from({ length: 8 }, (_, i) => at(`e${i}`, {}));
    show();
    expect(screen.getAllByText("Franck Tetard")).toHaveLength(6);
    await userEvent.click(screen.getByRole("button", { name: "Show all 8" }));
    expect(screen.getAllByText("Franck Tetard")).toHaveLength(8);
  });

  it("says when nothing is recorded yet", () => {
    events = [];
    show();
    expect(screen.getByText("No changes recorded yet.")).toBeInTheDocument();
  });
});
