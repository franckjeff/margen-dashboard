import { write, type EmailFacts } from "../../../supabase/functions/send-emails/templates";

const details = {
  bug_report_id: "b1",
  bug_number: "21",
  bug_title: "Save does <nothing>",
  bug_status: "fixed",
  description: "I clicked Save",
  page: "Custom Orders › New (#/customs)",
  reporter_name: "Alex Sample",
  reporter_role: "club",
  resolution: "The button works again.",
  fixed_in: "1.2.0",
  body: "Which order was it?",
  written_by: "Sam Admin",
  first_name: "Alex",
};
const email = (kind: EmailFacts["kind"], extra: Record<string, string> = {}): EmailFacts => ({
  kind,
  order_id: null,
  order_request_id: null,
  lead_id: null,
  sample: false,
  details: { ...details, ...extra },
});

describe("bug report emails", () => {
  it("tells the admins about a new report, with who reported it and where", () => {
    const m = write(email("bug_reported"), "https://app.example");
    expect(m.subject).toBe("Bug reported: Save does <nothing>");
    expect(m.text).toContain("Reported by: Alex Sample · Club");
    expect(m.text).toContain("Where: Custom Orders › New (#/customs)");
    expect(m.text).toContain("https://app.example/#/bugs/21");
    // What people type is escaped in the HTML.
    expect(m.html).toContain("Save does &lt;nothing&gt;");
  });

  it("passes on an admin's question, and the answer back", () => {
    expect(write(email("bug_note_from_admin"), "https://app.example").text).toContain("Note: Which order was it?");
    expect(write(email("bug_note_from_reporter", { written_by: "Alex Sample" }), "https://app.example").subject).toBe(
      'Alex Sample added a note to the bug "Save does <nothing>"',
    );
  });

  it("says what was fixed, or why it's closed", () => {
    const fixed = write(email("bug_closed"), "https://app.example");
    expect(fixed.subject).toBe("Fixed: Save does <nothing>");
    expect(fixed.text).toContain("What was fixed: The button works again.");
    expect(fixed.text).toContain("Fixed in version: 1.2.0");
    const closed = write(email("bug_closed", { bug_status: "closed", fixed_in: "" }), "https://app.example");
    expect(closed.subject).toBe("Your bug report is closed: Save does <nothing>");
    expect(closed.text).toContain("Why it's closed: The button works again.");
    expect(closed.text).not.toContain("Fixed in version");
  });

  it("has a sample of each", () => {
    for (const kind of ["bug_reported", "bug_note_from_admin", "bug_note_from_reporter", "bug_closed"] as const) {
      const m = write({ ...email(kind), sample: true }, "https://app.example");
      expect(m.subject).toMatch(/^\[Sample\] /);
      expect(m.text).toContain("The Save button does nothing");
    }
  });
  it("words a feature suggestion as a suggestion", () => {
    expect(write(email("bug_reported", { bug_kind: "feature" }), "https://app.example").subject).toBe("Feature suggested: Save does <nothing>");
    expect(write(email("bug_note_from_admin", { bug_kind: "feature" }), "https://app.example").subject).toBe("About your suggestion: Save does <nothing>");
    const done = write(email("bug_closed", { bug_kind: "feature" }), "https://app.example");
    expect(done.subject).toBe("Done: Save does <nothing>");
    expect(done.text).toContain("Added in version: 1.2.0");
  });
});
