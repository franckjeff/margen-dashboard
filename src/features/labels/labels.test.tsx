import { render, screen } from "@testing-library/react";
import { LabelPicker, matchesAutomation } from "./labels";

const labels = [
  { id: "bot", name: "Automation", color: "purple" },
  { id: "shoot", name: "Shoot", color: "blue" },
];
vi.mock("../../data/queries", async (original) => ({
  ...(await original<typeof import("../../data/queries")>()),
  useLabels: () => ({ data: labels, isPending: false }),
}));
vi.mock("../../components/Notice", () => ({ useNotice: () => ({ notify: () => {} }) }));
vi.mock("@tanstack/react-query", async (original) => ({ ...(await original<typeof import("@tanstack/react-query")>()), useQueryClient: () => ({}) }));

const chosen = () => (document.querySelector("input[name=label_ids]") as HTMLInputElement).value;

describe("the Automation label", () => {
  it("is added when the task goes to an automation account, and taken off when it goes to a person", () => {
    const { rerender } = render(<LabelPicker initial={[{ label_id: "shoot" }]} role="admin" automation={false} />);
    expect(chosen()).toBe("shoot");
    rerender(<LabelPicker initial={[{ label_id: "shoot" }]} role="admin" automation />);
    expect(chosen()).toBe("shoot,bot");
    expect(screen.getByText("Automation")).toBeInTheDocument();
    rerender(<LabelPicker initial={[{ label_id: "shoot" }]} role="admin" automation={false} />);
    expect(chosen()).toBe("shoot");
  });

  it("stays on a task someone labelled by hand, given to a person", () => {
    render(<LabelPicker initial={[{ label_id: "bot" }]} role="admin" automation={false} />);
    expect(chosen()).toBe("bot");
  });

  it("filters the Tasks lists into automation and manual tasks", () => {
    const bot = [{ label_id: "bot" }];
    const person = [{ label_id: "shoot" }];
    expect(matchesAutomation(bot, "", "bot")).toBe(true);
    expect(matchesAutomation(bot, "automation", "bot")).toBe(true);
    expect(matchesAutomation(person, "automation", "bot")).toBe(false);
    expect(matchesAutomation(person, "manual", "bot")).toBe(true);
    expect(matchesAutomation(undefined, "manual", "bot")).toBe(true);
    expect(matchesAutomation(bot, "manual", "bot")).toBe(false);
  });
});
