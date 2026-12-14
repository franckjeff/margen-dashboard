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
  with_name: "Franck Sample, Sam Sample",
  cancelled_by: "Franck Sample",
  meeting_kind: "in_person",
  place: "MARGEN office",
  call_link: null,
  is_proposer: false,
  answers: "Alex Sample: accepted\nSam Sample: no answer yet",
  answered_by: "Alex Sample",
  attendees: [
    { name: "Alex Sample", email: "alex@example.com" },
    { name: "Sam Sample", email: "sam@example.com" },
  ],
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
  it("invite with the time in the reader's time zone, how and where, and who's coming", () => {
    const message = write(email("meeting_proposed"), "https://app.example", now);
    expect(message.subject).toBe("Franck Sample invited you: Catch-up, about orders");
    expect(message.text).toMatch(/When: Tue, Dec 1, 10:00\sAM – 10:30\sAM GMT\+1/);
    expect(message.text).toContain("How: In person");
    expect(message.text).toContain("Where: MARGEN office");
    expect(message.text).toContain("With: Franck Sample, Sam Sample");
    expect(message.text).toContain("https://app.example/#/availability");
    const mine = write({ ...email("meeting_proposed"), details: { ...details, is_proposer: true } }, "https://app.example", now);
    expect(mine.subject).toBe("Meeting booked: Catch-up, about orders");
  });

  it("tell the person who proposed it about each answer", () => {
    const message = write(email("meeting_declined"), "https://app.example", now);
    expect(message.subject).toBe("Alex Sample can't go: Catch-up, about orders");
    expect(message.text).toContain("Sam Sample: no answer yet");
    expect(message.attachments).toBeUndefined();
  });

  it("come with a calendar invite for everyone in it", () => {
    const message = write(email("meeting_proposed"), "https://app.example", now, "MARGEN <noreply@example.com>");
    expect(message.attachments).toHaveLength(1);
    const [invite] = message.attachments!;
    expect(invite.content_type).toBe("text/calendar; charset=utf-8; method=REQUEST");
    // Long lines are folded onto the next, which starts with a space.
    const ics = decode(invite.content).replace(/\r\n /g, "");
    expect(ics).toContain("METHOD:REQUEST\r\n");
    expect(ics).toContain("UID:meeting-m1@margen-dashboard\r\n");
    expect(ics).toContain("DTSTART:20261201T090000Z\r\n");
    expect(ics).toContain("DTEND:20261201T093000Z\r\n");
    expect(ics).toContain("SUMMARY:Catch-up\\, about orders\r\n");
    expect(ics).toContain("ORGANIZER;CN=MARGEN Dashboard:mailto:noreply@example.com\r\n");
    expect(ics).toContain("mailto:alex@example.com");
    expect(ics).toContain("mailto:sam@example.com");
    expect(ics).toContain("mailto:franck@example.com");
    expect(ics).toContain("LOCATION:MARGEN office\r\n");
  });

  it("send a calendar cancellation only for a meeting that was confirmed", () => {
    const cancelled = write(email("meeting_cancelled"), "https://app.example", now, "noreply@example.com");
    expect(decode(cancelled.attachments![0].content)).toContain("METHOD:CANCEL\r\n");
    const neverConfirmed = write({ ...email("meeting_cancelled"), details: { ...details, was_accepted: 0 } }, "https://app.example", now);
    expect(neverConfirmed.attachments).toBeUndefined();
  });

  it("send no invite with a sample", () => {
    expect(write(email("meeting_proposed", true), "https://app.example", now).attachments).toBeUndefined();
  });

  it("keep calendar lines short", () => {
    const ics = meetingInvite({ ...details, body: "x".repeat(200) }, undefined, false, now);
    expect(ics.split("\r\n").every((line) => line.length <= 75)).toBe(true);
    expect(ics).not.toContain("ORGANIZER");
  });
});
