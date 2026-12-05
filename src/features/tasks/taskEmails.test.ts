import { write, type EmailFacts } from "../../../supabase/functions/send-emails/templates";

const details = {
  task_id: "t1",
  task_title: "Send the <size> chart",
  margen_order_id: "MG-1001",
  assignee_name: "Sam Factory",
  body: "Sent it this morning.",
  written_by: "Sam Factory",
  first_name: "Alex",
};
const email = (kind: EmailFacts["kind"], extra: Record<string, string | null> = {}): EmailFacts => ({
  kind,
  order_id: null,
  order_request_id: null,
  lead_id: null,
  sample: false,
  details: { ...details, ...extra },
});

describe("task emails to the admin who created the task", () => {
  it("says the task is done, and who it was for", () => {
    const m = write(email("task_done"), "https://app.example");
    expect(m.subject).toBe("Done: Send the <size> chart");
    expect(m.text).toContain("For: Sam Factory");
    expect(m.text).toContain("https://app.example/#/tasks/t1");
    expect(m.html).toContain("Send the &lt;size&gt; chart");
  });

  it("passes on the note", () => {
    const m = write(email("task_note_added"), "https://app.example");
    expect(m.subject).toBe('Sam Factory added a note to the task "Send the <size> chart"');
    expect(m.text).toContain("Note: Sent it this morning.");
    expect(m.text).toContain("https://app.example/#/tasks/t1");
  });

  it("has a sample of each", () => {
    for (const kind of ["task_done", "task_note_added"] as const) {
      const m = write({ ...email(kind), sample: true, details: null }, "https://app.example");
      expect(m.subject).toMatch(/^\[Sample\] /);
      expect(m.text).toContain("Send the size chart for SAMPLE-001");
    }
  });
});
