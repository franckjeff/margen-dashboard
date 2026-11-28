import { meetingInvite, write, type EmailFacts } from "../../../supabase/functions/send-emails/templates";

const details = {
  meeting_id: "m1",
  meeting_title: "Catch-up, about orders",
  body: "Bring the numbers",
  starts_at: "2026-12-01T09:00:00+00:00",
  ends_at: "2026-12-01T09:30:00+00:00",
  sequence: 0,
  was_accepted: 1,
  time_zone: "Europe/Paris",
  first_name: "Alex",
  proposer_name: "Franck Sample",
  proposer_email: "franck@example.com",
  invitee_name: "Alex Sample",
  invitee_email: "alex@example.com",
  with_name: "Franck Sample",
  cancelled_by: "Franck Sample",
};
const email = (kind: EmailFacts["kind"], sample = false): EmailFacts => ({
  kind,
  order_id: null,
  order_request_id: null,
  lead_id: null,
  sample,
  details,
});
const decode = (base64: string) => new TextDecoder().decode(Uint8Array.from(atob(base64), (c) => c.charCodeAt(0)));
const now = new Date("2026-11-28T12:00:00Z");

describe("Meeting emails", () => {
  it("show the time in the reader's time zone", () => {
    const message = write(email("meeting_proposed"), "https://app.example", now);
    expect(message.subject).toBe("Franck Sample proposed a meeting: Catch-up, about orders");
    expect(message.text).toMatch(/When: Tue, Dec 1, 10:00\sAM – 10:30\sAM GMT\+1/);
    expect(message.text).toContain("https://app.example/#/availability");
    expect(message.attachments).toBeUndefined();
  });

  it("come with a calendar invite once the meeting is confirmed", () => {
    const message = write(email("meeting_accepted"), "https://app.example", now, "MARGEN <noreply@example.com>");
    expect(message.attachments).toHaveLength(1);
    const [invite] = message.attachments!;
    expect(invite.content_type).toBe("text/calendar; charset=utf-8; method=REQUEST");
    const ics = decode(invite.content);
    expect(ics).toContain("METHOD:REQUEST\r\n");
    expect(ics).toContain("UID:meeting-m1@margen-dashboard\r\n");
    expect(ics).toContain("DTSTART:20261201T090000Z\r\n");
    expect(ics).toContain("DTEND:20261201T093000Z\r\n");
    expect(ics).toContain("SUMMARY:Catch-up\\, about orders\r\n");
    expect(ics).toContain("ORGANIZER;CN=MARGEN Dashboard:mailto:noreply@example.com\r\n");
    expect(ics).toContain("mailto:alex@example.com");
  });

  it("send a calendar cancellation only for a meeting that was confirmed", () => {
    const cancelled = write(email("meeting_cancelled"), "https://app.example", now, "noreply@example.com");
    expect(decode(cancelled.attachments![0].content)).toContain("METHOD:CANCEL\r\n");
    const neverConfirmed = write({ ...email("meeting_cancelled"), details: { ...details, was_accepted: 0 } }, "https://app.example", now);
    expect(neverConfirmed.attachments).toBeUndefined();
  });

  it("send no invite with a sample", () => {
    expect(write(email("meeting_accepted", true), "https://app.example", now).attachments).toBeUndefined();
  });

  it("keep calendar lines short", () => {
    const ics = meetingInvite({ ...details, body: "x".repeat(200) }, undefined, false, now);
    expect(ics.split("\r\n").every((line) => line.length <= 75)).toBe(true);
    expect(ics).not.toContain("ORGANIZER");
  });
});
