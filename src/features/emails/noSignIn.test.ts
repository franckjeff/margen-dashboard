import { write, type Details, type EmailFacts } from "../../../supabase/functions/send-emails/templates";

const items = [
  { name: "RACER Tank · Men", code: "MTK", size: "M", quantity: 2, custom_name: null },
  { name: "RACER Tank · Men", code: "MTK", size: "L", quantity: 1, custom_name: "KAI <b>" },
  { name: "Cotton Tee", code: "COT-TEE", size: "S", quantity: 4, custom_name: null },
];
const details: Details = {
  margen_order_id: "2027_1_SHC",
  order_id: "o1",
  factory_name: "Red Knot",
  organization_name: "Sunset Hawaii Club",
  order_document: "job_sheet",
  order_status: "sent_to_factory",
  pieces: 7,
  addons: "Racer Jerseys: Name print",
  items,
  body: "Could you ship by Friday?",
  first_name: "Wendy",
};
const email = (kind: EmailFacts["kind"], extra: Details = {}, sample = false) =>
  write({ kind, order_id: "o1", order_request_id: null, lead_id: null, sample, details: { ...details, ...extra } }, "https://app.example");
const KINDS = ["order_assigned", "order_note_from_admin", "order_shipped"] as const;

describe("emails to a contact who can't sign in", () => {
  it.each(KINDS)("%s has no button and nothing about opening the Dashboard", (kind) => {
    for (const sample of [false, true]) {
      const m = email(kind, { can_open: false }, sample);
      expect(m.html).not.toContain("<a href=\"https://app.example");
      expect(m.text).not.toContain("https://app.example");
      expect(m.text).not.toMatch(/dashboard/i);
      expect(m.text).toMatch(/reply to this email/i);
    }
  });

  // can_open is missing while the database hasn't been updated yet.
  it.each(KINDS)("%s keeps its button for one who can, without the items", (kind) => {
    for (const extra of [{ can_open: true }, {}] as Details[]) {
      const m = email(kind, extra);
      expect(m.text).toContain("https://app.example/#/customs/o1");
      expect(m.text).not.toContain("COT-TEE");
      expect(m.text).not.toMatch(/reply to this email/i);
    }
  });

  it("lists a new order's items by size, with names and add-ons, and never the club", () => {
    const m = email("order_assigned", { can_open: false });
    expect(m.text).toContain("RACER Tank · Men (MTK): 3\n- M: 2\n- L, KAI <b>: 1\n\nCotton Tee (COT-TEE): 4\n- S: 4");
    expect(m.text).toContain("Add-ons: Racer Jerseys: Name print");
    expect(m.text).toContain("reply to this email with your job sheet");
    expect(m.html).toContain("KAI &lt;b&gt;");
    expect(m.html + m.text).not.toContain("Sunset Hawaii Club");
    expect(email("order_assigned", { can_open: false, order_document: "pi" }).text).toContain("with your PI");
  });

  it("copes with an order that has no items yet", () => {
    expect(email("order_assigned", { can_open: false, items: [] }).text).not.toContain("Items");
  });
});
