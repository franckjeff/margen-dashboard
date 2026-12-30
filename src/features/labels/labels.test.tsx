import { render, screen } from "@testing-library/react";
import { LabelPicker } from "./labels";

const labels = [
  { id: "bot", name: "Automation", color: "purple" },
  { id: "shoot", name: "Shoot", color: "blue" },
  { id: "design", name: "Design", color: "pink", purpose: "design" },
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
});

describe("the Design label", () => {
  const picker = (props: { designer?: boolean; initial?: { label_id: string }[] }) => <LabelPicker initial={props.initial ?? []} role="admin" designer={props.designer} />;

  it("is added when the task goes to a Designer, and can't be taken off while they have it", () => {
    const { rerender } = render(picker({ designer: false }));
    expect(chosen()).toBe("");
    rerender(picker({ designer: true }));
    expect(chosen()).toBe("design");
    expect(screen.queryByRole("button", { name: "Take off Design" })).not.toBeInTheDocument();
    rerender(picker({ designer: false }));
    expect(chosen()).toBe("");
  });

  it("stays when the task already had it and leaves the Designer", () => {
    const initial = [{ label_id: "design" }];
    const { rerender } = render(picker({ designer: true, initial }));
    rerender(picker({ designer: false, initial }));
    expect(chosen()).toBe("design");
    expect(screen.getByRole("button", { name: "Take off Design" })).toBeInTheDocument();
  });
});
