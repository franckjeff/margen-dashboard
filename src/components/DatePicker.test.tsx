import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { addDays, addMonths, DatePicker, monthGrid, shortDay, todayIso } from "./DatePicker";
import { formatDay } from "../lib/format";

describe("date helpers", () => {
  it("adds days and months across month ends", () => {
    expect(addDays("2026-11-30", 1)).toBe("2026-12-01");
    expect(addDays("2026-03-01", -1)).toBe("2026-02-28");
    expect(addMonths("2027-01-31", 1)).toBe("2027-02-28");
    expect(addMonths("2026-12-15", 1)).toBe("2027-01-15");
  });

  it("shows whole weeks, Sunday first", () => {
    const days = monthGrid("2026-11-01");
    // Nov 1, 2026 is a Sunday; November has 30 days, so 5 weeks.
    expect(days[0]).toBe("2026-11-01");
    expect(days).toHaveLength(35);
    expect(monthGrid("2026-12-01")[0]).toBe("2026-11-29");
  });

  it("leaves out this year", () => {
    const today = new Date(2026, 10, 28);
    expect(shortDay("2026-12-08", today)).not.toMatch(/2026/);
    expect(shortDay("2027-01-08", today)).toMatch(/2027/);
  });
});

// A picker that keeps what's picked, like a saved field.
function Field({ start = null, onChange }: { start?: string | null; onChange: (day: string | null) => void }) {
  const [value, setValue] = useState(start);
  return (
    <DatePicker
      label="Estimated shipping date"
      value={value}
      onChange={(day) => {
        setValue(day);
        onChange(day);
      }}
    />
  );
}

describe("DatePicker", () => {
  it("opens a calendar on the chosen month and saves the day picked", async () => {
    const user = userEvent.setup();
    const changed = vi.fn();
    render(<Field start="2026-12-08" onChange={changed} />);
    await user.click(screen.getByRole("button", { name: `Estimated shipping date: ${formatDay("2026-12-08")}` }));
    const calendar = screen.getByRole("dialog", { name: "Estimated shipping date" });
    expect(calendar).toBeInTheDocument();
    expect(screen.getByRole("button", { name: formatDay("2026-12-08") })).toHaveAttribute("aria-pressed", "true");
    await user.click(screen.getByRole("button", { name: formatDay("2026-12-15") }));
    expect(changed).toHaveBeenCalledWith("2026-12-15");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("moves between days with the arrow keys and closes with Escape, saving nothing", async () => {
    const user = userEvent.setup();
    const changed = vi.fn();
    render(<Field start="2026-12-31" onChange={changed} />);
    await user.click(screen.getByRole("button", { name: /Estimated shipping date:/ }));
    expect(screen.getByRole("button", { name: formatDay("2026-12-31") })).toHaveFocus();
    // Into the next month.
    await user.keyboard("{ArrowRight}");
    expect(screen.getByRole("button", { name: formatDay("2027-01-01") })).toHaveFocus();
    await user.keyboard("{Enter}");
    expect(changed).toHaveBeenCalledWith("2027-01-01");
    await user.click(screen.getByRole("button", { name: /Estimated shipping date:/ }));
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(changed).toHaveBeenCalledTimes(1);
  });

  it("sets today, and clears the date", async () => {
    const user = userEvent.setup();
    const changed = vi.fn();
    render(<Field onChange={changed} />);
    await user.click(screen.getByRole("button", { name: "Estimated shipping date: not set" }));
    expect(screen.queryByRole("button", { name: "Clear" })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Today" }));
    expect(changed).toHaveBeenLastCalledWith(todayIso());
    await user.click(screen.getByRole("button", { name: /Estimated shipping date:/ }));
    await user.click(screen.getByRole("button", { name: "Clear" }));
    expect(changed).toHaveBeenLastCalledWith(null);
    expect(screen.getByRole("button", { name: "Estimated shipping date: not set" })).toBeInTheDocument();
  });
});
