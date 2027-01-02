// The email templates: what each kind of email says and looks like.
//
// Used by the send-emails function to write each email, and by the app's Email Settings page to preview
// them, so the preview is always the real thing. Plain TypeScript only: it runs on Deno and in the browser.

export type Kind =
  | "order_assigned"
  | "order_shipped"
  | "order_request"
  | "quote_request"
  | "athlete_note_added"
  | "order_note_from_factory"
  | "order_note_from_admin"
  | "task_assigned"
  | "task_done"
  | "task_note_added"
  | "meeting_proposed"
  | "meeting_accepted"
  | "meeting_declined"
  | "meeting_cancelled"
  | "bug_reported"
  | "bug_note_from_admin"
  | "bug_note_from_reporter"
  | "bug_closed"
  | "job_sheet_added"
  | "project_owner"
  | "project_delegate"
  | "project_due_soon"
  | "project_note_added"
  | "note_mention"
  | "event_added"
  | "social_submitted"
  | "social_decided"
  | "social_changes_requested"
  | "social_note_added"
  | "design_review"
  | "design_approved"
  | "design_changes_requested";
export type Details = Record<string, string | number | boolean | null | { name?: unknown; email?: unknown }[] | OrderItem[]>;
// A line of an order, in an email to someone who can't open it.
export type OrderItem = { name: string; code: string; size: string; quantity: number; custom_name: string | null };

// What a template needs to know about the email it writes.
export type EmailFacts = {
  kind: Kind;
  order_id: string | null;
  order_request_id: string | null;
  lead_id: string | null;
  // A sample has made-up details, and its button opens the Dashboard's home page. Its details may say can_open: false,
  // for the email as a contact without an account gets it.
  sample: boolean;
  details: Details | null;
};

// A file sent with the email, its content in base64 (Resend's attachment format).
export type Attachment = { filename: string; content: string; content_type: string };
export type Message = { subject: string; html: string; text: string; attachments?: Attachment[] };

// Must match src/lib/constants.ts.
const ORDER_STATUSES: Record<string, string> = {
  new: "New",
  sent_to_factory: "Sent to factory",
  factory_accepted: "Accepted",
  artwork_approved: "Artwork approved",
  in_production: "In production",
  shipped: "Shipped",
  cancelled: "Cancelled",
};

// Everything from the database is escaped: quote requests come from a public page.
const escape = (value: unknown) =>
  String(value ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

// Formatted text (a task's description) as plain lines: list items get a bullet, pictures say they're there, and the
// rest of the formatting goes. Plain text is left as it is.
const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', "#39": "'", nbsp: " " };
export function plainText(value: unknown): unknown {
  if (typeof value !== "string" || !/^<(p|ul|ol|img)[\s>]/i.test(value.trim())) return value;
  return value
    .replace(/<img[^>]*>/gi, "\n[picture]\n")
    .replace(/<li[^>]*>/gi, "\n• ")
    .replace(/<br\s*\/?>|<\/p>|<\/[uo]l>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&(amp|lt|gt|quot|#39|nbsp);/g, (_, name: string) => ENTITIES[name])
    .replace(/\n\s*\n+/g, "\n")
    .trim();
}

const day = (value: unknown) =>
  value ? new Date(`${value}T00:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" }) : "";

// A meeting's time in the time zone of the person the email is for, e.g. "Tue, Dec 1, 10:00 AM – 10:30 AM GMT+1".
function meetingTime(d: Details) {
  if (!d.starts_at || !d.ends_at) return "";
  const timeZone = String(d.time_zone || "UTC");
  const start = new Date(String(d.starts_at)).toLocaleString("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZone,
  });
  const end = new Date(String(d.ends_at)).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", timeZone, timeZoneName: "short" });
  return `${start} – ${end}`;
}

// iCalendar (.ics) text: escaped values, UTC times, and lines folded at 75 characters.
const icsText = (value: unknown) =>
  String(value ?? "").replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");
const icsTime = (value: unknown) => new Date(String(value)).toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
const fold = (line: string) => line.match(/.{1,74}/g)!.join("\r\n ");

// How and where a meeting happens, for emails: "Call", "In person".
const KINDS: Record<string, string> = { call: "Call", in_person: "In person" };
const where = (d: Details) => (d.meeting_kind === "in_person" ? d.place : d.call_link) || null;

// The calendar invite for a meeting, sent when it's proposed, or the cancellation that takes it out of calendars
// again. Its UID stays the same and its SEQUENCE goes up, so calendars replace the meeting they have. The Dashboard's
// sender is the organizer; answering happens in the Dashboard, so nobody is asked to reply.
export function meetingInvite(d: Details, sender: string | undefined, cancel: boolean, now = new Date()) {
  const organizer = sender?.match(/<([^>]+)>/)?.[1] ?? sender?.trim();
  const attendee = (name: unknown, email: unknown) =>
    email ? [`ATTENDEE;CN=${icsText(name || email)};ROLE=REQ-PARTICIPANT;PARTSTAT=ACCEPTED;RSVP=FALSE:mailto:${email}`] : [];
  // The person who proposed it, then everyone invited (older details name one invitee).
  const guests = Array.isArray(d.attendees)
    ? (d.attendees as { name?: unknown; email?: unknown }[])
    : d.invitee_email
      ? [{ name: d.invitee_name, email: d.invitee_email }]
      : [];
  const place = where(d);
  const description = [d.body, d.meeting_kind === "call" && d.call_link ? `Join the call: ${d.call_link}` : null].filter(Boolean).join("\n\n");
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//MARGEN//Dashboard//EN",
    "CALSCALE:GREGORIAN",
    `METHOD:${cancel ? "CANCEL" : "REQUEST"}`,
    "BEGIN:VEVENT",
    `UID:meeting-${d.meeting_id}@margen-dashboard`,
    `SEQUENCE:${Number(d.sequence ?? 0)}`,
    `DTSTAMP:${icsTime(now.toISOString())}`,
    `DTSTART:${icsTime(d.starts_at)}`,
    `DTEND:${icsTime(d.ends_at)}`,
    `SUMMARY:${icsText(d.meeting_title)}`,
    ...(description ? [`DESCRIPTION:${icsText(description)}`] : []),
    ...(place ? [`LOCATION:${icsText(place)}`] : []),
    ...(organizer ? [`ORGANIZER;CN=MARGEN Dashboard:mailto:${organizer}`] : []),
    ...attendee(d.proposer_name, d.proposer_email),
    ...guests.flatMap((g) => attendee(g.name, g.email)),
    `STATUS:${cancel ? "CANCELLED" : "CONFIRMED"}`,
    "TRANSP:OPAQUE",
    "END:VEVENT",
    "END:VCALENDAR",
  ];
  return lines.map(fold).join("\r\n") + "\r\n";
}

// Base64 of text as UTF-8, in Deno and in the browser.
function base64(text: string) {
  let binary = "";
  new TextEncoder().encode(text).forEach((byte) => (binary += String.fromCharCode(byte)));
  return btoa(binary);
}

const inviteFile = (d: Details, sender: string | undefined, cancel: boolean, now: Date): Attachment => ({
  filename: cancel ? "cancelled-meeting.ics" : "meeting.ics",
  content: base64(meetingInvite(d, sender, cancel, now)),
  content_type: `text/calendar; charset=utf-8; method=${cancel ? "CANCEL" : "REQUEST"}`,
});

// Must match src/lib/constants.ts.
const ROLES: Record<string, string> = { admin: "Admin", factory: "Factory", club: "Club", dealer: "Dealer", athlete: "Athlete", marketing: "Marketing", designer: "Designer" };

const isLink = (value: unknown) => typeof value === "string" && /^https?:\/\//i.test(value);

type Row = [label: string, value: unknown, link?: boolean];

// The white MARGEN Customs logo on the black header, served by the Dashboard itself (public/email-logo.png). Its alt
// text shows, in white, where a mail app blocks images.
export const logoHeader = (appUrl: string) =>
  `<tr><td style="background:#111111;padding:18px 24px"><img src="${escape(appUrl)}/email-logo.png" width="180" height="44" alt="MARGEN Customs" style="display:block;border:0;width:180px;height:44px;color:#ffffff;font-size:18px;letter-spacing:3px"></td></tr>`;

// How an email ends: a button into the Dashboard or, for someone who can't sign in, what to do instead.
type End = { label: string; url: string } | { say: string };

// An order's items, each with its sizes under it.
function itemsTable(items: OrderItem[]) {
  const groups: { title: string; pieces: number; lines: OrderItem[] }[] = [];
  for (const i of items) {
    const title = `${i.name} (${i.code})`;
    if (groups.at(-1)?.title !== title) groups.push({ title, pieces: 0, lines: [] });
    const group = groups.at(-1)!;
    group.pieces += Number(i.quantity);
    group.lines.push(i);
  }
  const cell = "padding:5px 12px 5px 0;border-top:1px solid #eeebe2;vertical-align:top";
  const html = groups.length
    ? `<h2 style="font-size:15px;font-weight:600;margin:0 0 8px">Items</h2>
<table role="presentation" cellpadding="0" cellspacing="0" style="margin:0 0 20px;border-collapse:collapse;width:100%">
${groups
  .map(
    (g) =>
      `<tr><td colspan="2" style="padding:12px 12px 5px 0;font-weight:600">${escape(g.title)}</td><td style="padding:12px 0 5px;font-weight:600;text-align:right">${g.pieces}</td></tr>` +
      g.lines
        .map(
          (l) =>
            `<tr><td style="${cell};white-space:nowrap;color:#666666">${escape(l.size)}</td><td style="${cell}">${escape(l.custom_name)}</td><td style="${cell};padding-right:0;text-align:right">${escape(l.quantity)}</td></tr>`,
        )
        .join(""),
  )
  .join("")}
</table>`
    : "";
  const text = groups.length
    ? ["", "Items", ...groups.flatMap((g) => ["", `${g.title}: ${g.pieces}`, ...g.lines.map((l) => `- ${l.size}${l.custom_name ? `, ${l.custom_name}` : ""}: ${l.quantity}`)])]
    : [];
  return { html, text };
}

// One email: a heading, a few lines of text, a table of details, an order's items if given, and how it ends.
function layout(title: string, intro: string[], rows: Row[], end: End, appUrl: string, orderItems: OrderItem[] = []) {
  const items = itemsTable(orderItems);
  const shown = rows
    .map(([label, value, link]): Row => [label, plainText(value), link])
    .filter(([, value]) => value !== null && value !== undefined && value !== "");
  const html = `<!doctype html><html><body style="margin:0;background:#f8f7f3;font-family:Montserrat,Arial,sans-serif;color:#111111">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f8f7f3;padding:24px 12px"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border:1px solid #e2ded3">
${logoHeader(appUrl)}
<tr><td style="padding:24px">
<h1 style="font-size:20px;font-weight:400;letter-spacing:0.5px;text-transform:uppercase;margin:0 0 14px">${escape(title)}</h1>
${intro.map((line) => `<p style="margin:0 0 10px;line-height:1.7">${escape(line)}</p>`).join("")}
<table role="presentation" cellpadding="0" cellspacing="0" style="margin:14px 0 20px;border-collapse:collapse;width:100%">
${shown
  .map(
    ([label, value, link]) =>
      `<tr><td style="padding:6px 12px 6px 0;color:#666666;white-space:nowrap;vertical-align:top">${escape(label)}</td><td style="padding:6px 0;font-weight:600">${
        link && isLink(value) ? `<a href="${escape(value)}" style="color:#0476a8">${escape(value)}</a>` : escape(value).replace(/\n/g, "<br>")
      }</td></tr>`,
  )
  .join("")}
</table>
${items.html}${
  "say" in end
    ? `<p style="margin:0;padding:12px 16px;background:#f8f7f3;border-left:3px solid #111111;font-weight:600;line-height:1.7">${escape(end.say)}</p>`
    : `<a href="${escape(end.url)}" style="display:inline-block;background:#111111;color:#ffffff;text-decoration:none;font-weight:400;text-transform:uppercase;letter-spacing:0.5px;padding:11px 20px">${escape(end.label)}</a>`
}
</td></tr>
<tr><td style="padding:14px 24px;color:#666666;font-size:12px;border-top:1px solid #e2ded3">Sent automatically by the MARGEN Dashboard.</td></tr>
</table></td></tr></table></body></html>`;
  const text = [title, "", ...intro, "", ...shown.map(([label, value]) => `${label}: ${value}`), ...items.text, "", "say" in end ? end.say : `${end.label}: ${end.url}`].join("\n");
  return { html, text };
}

// Writes one email. A sample uses made-up details (only the greeting's first name is real) and says so in its subject.
// sender is the From address, the organizer of meeting invites. Samples come without invites.
export function write(email: EmailFacts, appUrl: string, today = new Date(), sender?: string): Message {
  const real = email.details ?? {};
  const d = email.sample ? { ...sampleDetails(today), first_name: real.first_name ?? null, can_open: real.can_open ?? true } : real;
  // A factory's or club's contact who can't sign in, as the database says when the email is sent: no button, and nothing
  // about the Dashboard. They answer by email.
  const noSignIn = d.can_open === false;
  const hello = d.first_name ? `Hello ${d.first_name},` : "Hello,";
  const open = (path: string) => (email.sample ? `${appUrl}/` : `${appUrl}/#/${path}`);
  // The email layout, with the logo served from this Dashboard.
  const page = (title: string, intro: string[], rows: Row[], end: End, items?: OrderItem[]) => layout(title, intro, rows, end, appUrl, items);
  const order = open(`customs/${email.order_id}`);
  const socialRows: Row[] = [
    ["Post", d.post_options ? null : d.post_title],
    ["Options", d.post_options],
    ["Date", d.post_date],
    ["Event", d.event_name],
    ["Prepared by", d.created_by],
  ];
  const message = (() => {
    switch (email.kind) {
      // To the factory's default contact. Factories don't see club details, so none are included.
      case "order_assigned": {
        const document = d.order_document === "job_sheet" ? "job sheet" : "PI";
        return {
          subject: `New MARGEN order ${d.margen_order_id} for ${d.factory_name}`,
          ...page(
            `Order ${d.margen_order_id} is sent to ${d.factory_name}`,
            [
              hello,
              noSignIn
                ? "MARGEN has sent a new order to your factory. Here is what to make."
                : `MARGEN has sent a new order to your factory. Open it in the Dashboard to see its items and sizes, then add your ${document} to agree to it.`,
            ],
            [
              ["Margen order ID", d.margen_order_id],
              ["Factory order ID", d.factory_order_id],
              ["Order status", noSignIn ? null : (ORDER_STATUSES[String(d.order_status)] ?? d.order_status)],
              ["Pieces", d.pieces],
              ["Add-ons", noSignIn ? d.addons : null],
              ["Estimated shipping", day(d.estimated_ship_date)],
            ],
            noSignIn
              ? { say: `To agree to this order, reply to this email with your ${document}, your own order ID and the estimated shipping date.` }
              : { label: "Open the order", url: order },
            noSignIn ? (d.items as OrderItem[]) : [],
          ),
        };
      }
      // To the organization's default contact. Clubs don't see factory details, so none are included.
      case "order_shipped":
        return {
          subject: `Your MARGEN order ${d.margen_order_id} has shipped`,
          ...page(
            `Order ${d.margen_order_id} has shipped`,
            [hello, `Good news: your order for ${d.organization_name} is on its way.`],
            [
              ["Order", d.margen_order_id],
              ["Pieces", d.pieces],
              ["Shipped on", day(d.actual_ship_date)],
              ["Shipping method", d.shipping_method],
              ["Tracker", d.tracking_number, true],
            ],
            noSignIn ? { say: "Any questions? Reply to this email." } : { label: "See your order", url: order },
          ),
        };
      // To the admins.
      case "order_request":
        return {
          subject: `New order request from ${d.organization_name}`,
          ...page(
            `New order request from ${d.organization_name}`,
            [hello, "A club sent an order request from the Order Entry page."],
            [
              ["Organization", d.organization_name],
              ["Contact", d.contact_name],
              ["Email", d.email],
              ["Phone", d.phone],
              ["Pieces", d.pieces],
              ["Notes", d.notes],
            ],
            { label: "Review the request", url: open(`order-requests/${email.order_request_id}`) },
          ),
        };
      // To the admins: someone asked for a quote on the public page. It is saved as a lead.
      case "quote_request":
        return {
          subject: `New quote request from ${d.organization_name || d.contact_name}`,
          ...page(
            `New quote request from ${d.organization_name || d.contact_name}`,
            [hello, "Someone asked for a quote on the MARGEN website. They are now on the Leads page."],
            [
              ["Name", d.contact_name],
              ["Organization", d.organization_name],
              ["Email", d.email],
              ["Phone", d.phone],
              ["Country", d.country],
              ["Message", d.notes],
            ],
            { label: "Open the lead", url: open(`leads/${email.lead_id}`) },
          ),
        };
      // To the admins, except the one who made the change.
      case "athlete_note_added": {
        return {
          subject: `New note for ${d.athlete_name}`,
          ...page(
            `New note for ${d.athlete_name}`,
            [hello, `A note was added for the athlete ${d.athlete_name}.`],
            [
              ["Athlete", d.athlete_name],
              ["Note", d.body],
              ["Written by", d.written_by],
            ],
            { label: "Open the athlete", url: open(`athletes/${d.athlete_id}`) },
          ),
        };
      }
      // To the admins: the factory added a note to one of its orders.
      case "order_note_from_factory":
        return {
          subject: `${d.factory_name} added a note to order ${d.margen_order_id}`,
          ...page(
            `Note from ${d.factory_name} on order ${d.margen_order_id}`,
            [hello, `${d.factory_name} added a note to order ${d.margen_order_id}.`],
            [
              ["Order", d.margen_order_id],
              ["Factory order ID", d.factory_order_id],
              ["Note", d.body],
              ["Written by", d.written_by],
            ],
            { label: "Open the order", url: open(`customs/${d.order_id}`) },
          ),
        };
      // To the factory's default contact: MARGEN added a note to one of the factory's orders. No club details.
      case "order_note_from_admin":
        return {
          subject: `MARGEN added a note to order ${d.margen_order_id}`,
          ...page(
            `Note from MARGEN on order ${d.margen_order_id}`,
            [hello, `MARGEN added a note to order ${d.margen_order_id}.${noSignIn ? "" : " You can reply with a note on the order in the Dashboard."}`],
            [
              ["Order", d.margen_order_id],
              ["Factory order ID", d.factory_order_id],
              ["Note", d.body],
              ["Written by", d.written_by],
            ],
            noSignIn ? { say: "To answer, reply to this email." } : { label: "Open the order", url: open(`customs/${d.order_id}`) },
          ),
        };
      // To the admin or factory user a task was given to. Only the order's MARGEN ID: no club details.
      case "task_assigned":
        return {
          subject: `New task for you: ${d.task_title}`,
          ...page(
            d.task_title ? String(d.task_title) : "New task",
            [hello, `${d.written_by || "MARGEN"} gave you a task in the MARGEN Dashboard.`],
            [
              ["Task", d.task_title],
              ["Project", d.project_name],
              ["Due", day(d.due_date)],
              ["Order", d.margen_order_id],
              ["Details", d.body],
              ["From", d.written_by],
            ],
            { label: "Open the task", url: open(`tasks/${d.task_number ?? d.task_id}`) },
          ),
        };
      // To the admin or Marketing user made a project's owner, or one of its Delegate Admins.
      case "project_owner":
      case "project_delegate":
        return {
          subject: email.kind === "project_owner" ? `You now own the project "${d.project_name}"` : `You now help manage the project "${d.project_name}"`,
          ...page(
            String(d.project_name ?? "Project"),
            [
              hello,
              email.kind === "project_owner"
                ? "You're now the owner of this project in the MARGEN Dashboard: its tasks, notes and calls are yours to look after."
                : `You're now a Delegate Admin of this project${d.owner_name ? `, with ${d.owner_name}` : ""}: you can change it, give its tasks and add its notes and calls.`,
            ],
            [
              ["Project", d.project_name],
              ["Owner", d.owner_name],
              ["Due", day(d.due_date)],
              ["Open tasks", d.open_tasks],
            ],
            { label: "Open the project", url: open(`projects/${d.project_id}`) },
          ),
        };
      // To a project's owner and Delegate Admins, 3 days before it's due.
      case "project_due_soon":
        return {
          subject: `Due ${day(d.due_date)}: ${d.project_name}`,
          ...page(
            `"${d.project_name}" is due soon`,
            [hello, `The project "${d.project_name}" is due on ${day(d.due_date)}.${d.open_tasks ? " These tasks are still open:" : " All its tasks are done."}`],
            [
              ["Project", d.project_name],
              ["Due", day(d.due_date)],
              ["Open tasks", d.open_tasks],
            ],
            { label: "Open the project", url: open(`projects/${d.project_id}`) },
          ),
        };
      // To a project's owner and Delegate Admins: someone else added a note to it.
      case "project_note_added":
        return {
          subject: `${d.written_by || "Someone"} added a note to the project "${d.project_name}"`,
          ...page(
            `Note on the project "${d.project_name}"`,
            [hello, `${d.written_by || "Someone"} added a note to a project you manage. You can answer with a note on the project in the Dashboard.`],
            [
              ["Project", d.project_name],
              ["Note", d.body],
              ["Written by", d.written_by],
            ],
            { label: "Open the project", url: open(`projects/${d.project_id}`) },
          ),
        };
      // To someone tagged with @ in a note: who tagged them, on what, and the note.
      case "note_mention":
        return {
          subject: `${d.written_by || "Someone"} mentioned you in a note on ${d.where_name ? `"${d.where_name}"` : `a ${d.where_kind}`}`,
          ...page(
            "You were mentioned in a note",
            [hello, `${d.written_by || "Someone"} mentioned you in a note on the ${d.where_kind}${d.where_name ? ` "${d.where_name}"` : ""}. It's also on your Dashboard, under Mentions.`],
            [
              [String(d.where_kind ?? "On").replace(/^./, (c) => c.toUpperCase()), d.where_name],
              ["Note", d.body],
              ["Written by", d.written_by],
            ],
            { label: "Open the note", url: open(String(d.path ?? "dashboard")) },
          ),
        };
      // To the admin who created a task: someone else marked it done.
      case "task_done":
        return {
          subject: `Done: ${d.task_title}`,
          ...page(
            "A task you gave is done",
            [hello, `The task "${d.task_title}" you gave${d.assignee_name ? ` to ${d.assignee_name}` : ""} is marked done.`],
            [
              ["Task", d.task_title],
              ["For", d.assignee_name],
              ["Order", d.margen_order_id],
            ],
            { label: "Open the task", url: open(`tasks/${d.task_number ?? d.task_id}`) },
          ),
        };
      // To whoever reviews a design: its Designer sent a version.
      case "design_review":
        return {
          subject: `Review ${d.design_version}: ${d.task_title}`,
          ...page(
            `${d.design_version} is ready for your review`,
            [hello, `${d.sent_by || "The Designer"} sent ${d.design_version} of "${d.task_title}" for your review. Look at the files on the task, then approve them or ask for changes.`],
            [
              ["Task", d.task_title],
              ["Project", d.project_name],
              ["Files", d.design_files],
              ["Message", d.design_message],
            ],
            { label: "Review the design", url: open(`tasks/${d.task_number ?? d.task_id}`) },
          ),
        };
      // To its Designer, once it's decided.
      case "design_approved":
        return {
          subject: `Approved: ${d.design_version} of ${d.task_title}`,
          ...page(
            `${d.design_version} is approved`,
            [hello, `${d.decided_by || "MARGEN"} approved ${d.design_version} of "${d.task_title}". The task is done.`],
            [
              ["Task", d.task_title],
              ["Note", d.design_note],
            ],
            { label: "Open the task", url: open(`tasks/${d.task_number ?? d.task_id}`) },
          ),
        };
      case "design_changes_requested":
        return {
          subject: `Changes requested: ${d.design_version} of ${d.task_title}`,
          ...page(
            `${d.design_version} needs changes`,
            [hello, `${d.decided_by || "MARGEN"} asked for changes to ${d.design_version} of "${d.task_title}". Update its files, or start a new version for bigger changes, then send it for review.`],
            [
              ["Task", d.task_title],
              ["What to change", d.design_note],
            ],
            { label: "Open the task", url: open(`tasks/${d.task_number ?? d.task_id}`) },
          ),
        };
      // To the admin who created a task: someone else added a note to it.
      case "task_note_added":
        return {
          subject: `${d.written_by || "Someone"} added a note to the task "${d.task_title}"`,
          ...page(
            `Note on the task "${d.task_title}"`,
            [
              hello,
              d.for_assignee
                ? `${d.written_by || "Someone"} added a note to your task. You can answer with a note on the task in the Dashboard.`
                : `${d.written_by || "Someone"} added a note to a task you gave. You can answer with a note on the task in the Dashboard.`,
            ],
            [
              ["Task", d.task_title],
              ["For", d.assignee_name],
              ["Note", d.body],
              ["Written by", d.written_by],
            ],
            { label: "Open the task", url: open(`tasks/${d.task_number ?? d.task_id}`) },
          ),
        };
      // To everyone in a new meeting, the person who proposed it too, with the calendar invite. Guests accept or
      // decline it on the Availability page.
      case "meeting_proposed":
        return {
          subject: d.is_proposer ? `Meeting booked: ${d.meeting_title}` : `${d.proposer_name} invited you: ${d.meeting_title}`,
          ...page(
            String(d.meeting_title ?? "New meeting"),
            [
              hello,
              d.is_proposer
                ? "Your meeting is booked, and everyone invited has the invite. Open the attached invite to add it to your calendar."
                : `${d.proposer_name} invited you to a meeting. Open the attached invite to add it to your calendar, and accept or decline it in the MARGEN Dashboard.`,
            ],
            [
              ["When", meetingTime(d)],
              ["How", KINDS[String(d.meeting_kind)] ?? null],
              [d.meeting_kind === "call" ? "Call link" : "Where", where(d)],
              ["With", d.with_name],
              ["Note", d.body],
            ],
            { label: d.is_proposer ? "Open Availability" : "Answer in the Dashboard", url: open("availability") },
          ),
          ...(email.sample ? {} : { attachments: [inviteFile(d, sender, false, today)] }),
        };
      // To the person who proposed it, when someone answers.
      case "meeting_accepted":
      case "meeting_declined": {
        const going = email.kind === "meeting_accepted";
        const who = d.answered_by || "Someone";
        return {
          subject: `${who} ${going ? "is going" : "can't go"}: ${d.meeting_title}`,
          ...page(
            `${who} ${going ? "is going" : "can't go"}`,
            [hello, `${who} ${going ? "accepted" : "declined"} your meeting. Here's where everyone stands.`],
            [
              ["Meeting", d.meeting_title],
              ["When", meetingTime(d)],
              ["Answers", d.answers],
            ],
            { label: "Open Availability", url: open("availability") },
          ),
        };
      }
      // To everyone invited, with a cancellation for their calendar.
      case "meeting_cancelled":
        return {
          subject: `Meeting cancelled: ${d.meeting_title}`,
          ...page(
            `${d.meeting_title} is cancelled`,
            [
              hello,
              `${d.cancelled_by || "Someone"} cancelled this meeting.` +
                (d.was_accepted ? " Open the attached cancellation to take it out of your calendar." : ""),
            ],
            [
              ["Meeting", d.meeting_title],
              ["When", meetingTime(d)],
              ["How", KINDS[String(d.meeting_kind)] ?? null],
              ["With", d.with_name],
            ],
            { label: "Open Availability", url: open("availability") },
          ),
          ...(email.sample || !d.was_accepted ? {} : { attachments: [inviteFile(d, sender, true, today)] }),
        };
      // To the admins, except one who reported it themselves.
      case "bug_reported": {
        const idea = d.bug_kind === "feature";
        return {
          subject: `${idea ? "Feature suggested" : "Bug reported"}: ${d.bug_title}`,
          ...page(
            `${idea ? "Feature suggested" : "Bug reported"}: ${d.bug_title}`,
            [hello, `${d.reporter_name || "Someone"} ${idea ? "suggested a feature for" : "reported a problem with"} the MARGEN Dashboard.`],
            [
              [idea ? "Suggestion" : "Bug", d.bug_title],
              [idea ? "Suggested by" : "Reported by", [d.reporter_name, ROLES[String(d.reporter_role)]].filter(Boolean).join(" · ")],
              ["Where", d.page],
              [idea ? "What they'd like" : "What happened", d.description],
            ],
            { label: idea ? "Open the suggestion" : "Open the bug report", url: open(`bugs/${d.bug_number ?? d.bug_report_id}`) },
          ),
        };
      }
      // To the person who reported it: MARGEN has a question or an update.
      case "bug_note_from_admin": {
        const what = d.bug_kind === "feature" ? "suggestion" : "bug report";
        return {
          subject: `About your ${what}: ${d.bug_title}`,
          ...page(
            `About your ${what}`,
            [hello, `${d.written_by || "MARGEN"} added a note to your ${what}. You can answer with a note on it in the Dashboard.`],
            [
              [d.bug_kind === "feature" ? "Suggestion" : "Bug", d.bug_title],
              ["Note", d.body],
              ["Written by", d.written_by],
            ],
            { label: `Open your ${what}`, url: open(`bugs/${d.bug_number ?? d.bug_report_id}`) },
          ),
        };
      }
      // To the admins: the person who reported it answered, or reopened it.
      // To the admins: someone other than an admin added an event (a club on the order form, an athlete, a dealer or a
      // Marketing user). Admins check it's right, and fix or remove it on Events.
      case "event_added":
        return {
          subject: `New event to check: ${d.event_name}`,
          ...page(
            `New event: ${d.event_name}`,
            [hello, `${d.added_by || "Someone"} added an event. Please check its name, date and place are right, and fix or remove it on Events if not.`],
            [
              ["Event", d.event_name],
              ["Date", d.event_date],
              ["Where", d.event_place],
              ["Added by", d.added_by_role ? `${d.added_by} (${d.added_by_role})` : d.added_by],
              ["Club", d.organization_name],
            ],
            { label: "Check the event", url: open(`events/${d.event_id}`) },
          ),
        };
      // To the admins: the factory added its job sheet or PI, or its artwork, to check and approve, or other files.
      case "job_sheet_added": {
        const [what, next] =
          d.added === "job_sheet" || d.added === "pi"
            ? [d.added === "pi" ? "PI" : "job sheet", "Check it against the order, then approve it: the order is then Accepted."]
            : d.added === "artwork"
              ? ["artwork", "Check it, then approve it: the factory can then start production."]
              : ["files", "They're under Files on the order."];
        return {
          subject: `${d.factory_name} added ${d.added === "job_sheet" || d.added === "pi" ? "a " : ""}${what} to order ${d.margen_order_id}`,
          ...page(
            `${what[0].toUpperCase()}${what.slice(1)} for order ${d.margen_order_id}`,
            [hello, `${d.factory_name} added ${d.added === "job_sheet" || d.added === "pi" ? "its " : ""}${what} to order ${d.margen_order_id}. ${next}`],
            [
              ["Order", d.margen_order_id],
              ["Factory order ID", d.factory_order_id],
              ["Club", d.organization_name],
              ["Files", d.files],
              ["Added by", d.added_by],
            ],
            { label: "Open the order", url: open(`customs/${d.order_id}`) },
          ),
        };
      }
      // Social calendar: to the admins, one email for all the options of a slot.
      case "social_submitted":
        return {
          subject: d.post_options ? `Posts to approve for ${d.post_date}` : `Post to approve: ${d.post_title}`,
          ...page(
            d.post_options ? "Posts are waiting for your approval" : "A post is waiting for your approval",
            [hello, d.post_options ? "There are several options for the same slot. Compare them and choose the winner." : "Look at it exactly as Instagram will show it, then approve it or ask for changes."],
            socialRows,
            { label: "Review", url: open("social/review") },
          ),
        };
      // To the person who made the post.
      case "social_decided":
        return {
          subject: d.post_options ? `Options decided for ${d.post_date}` : `Approved: ${d.post_title}`,
          ...page(
            d.post_options ? "Your options have been decided" : "Your post is approved",
            [hello, d.post_options ? "An admin chose between the options for this slot." : "An admin approved your post. It can now be scheduled."],
            socialRows,
            { label: "Open the post", url: open(`social/${d.social_post_id}`) },
          ),
        };
      case "social_changes_requested":
        return {
          subject: `Changes requested: ${d.post_title}`,
          ...page(
            "Your post needs changes",
            [hello, `${d.written_by || "An admin"} asked for changes. Make them, then submit the post again.`],
            [...socialRows, ["What to change", d.body]],
            { label: "Open the post", url: open(`social/${d.social_post_id}`) },
          ),
        };
      case "social_note_added":
        return {
          subject: `${d.written_by || "Someone"} commented on "${d.post_title}"`,
          ...page(
            `New comment on "${d.post_title}"`,
            [hello, `${d.written_by || "Someone"} commented on your post.`],
            [...socialRows, ["Comment", d.body]],
            { label: "Open the post", url: open(`social/${d.social_post_id}`) },
          ),
        };
      case "bug_note_from_reporter": {
        const idea = d.bug_kind === "feature";
        return {
          subject: `${d.written_by || "Someone"} added a note to the ${idea ? "suggestion" : "bug"} "${d.bug_title}"`,
          ...page(
            `Note on the ${idea ? "suggestion" : "bug report"} "${d.bug_title}"`,
            [hello, `${d.written_by || "The person who sent it"} added a note to their ${idea ? "suggestion" : "bug report"}.`],
            [
              [idea ? "Suggestion" : "Bug", d.bug_title],
              ["Note", d.body],
              ["Written by", d.written_by],
            ],
            { label: idea ? "Open the suggestion" : "Open the bug report", url: open(`bugs/${d.bug_number ?? d.bug_report_id}`) },
          ),
        };
      }
      // To the person who reported it, with the admin's closing note.
      case "bug_closed": {
        const fixed = d.bug_status === "fixed";
        if (d.bug_kind === "feature")
          return {
            subject: fixed ? `Done: ${d.bug_title}` : `Your suggestion is closed: ${d.bug_title}`,
            ...page(
              fixed ? `Your suggestion is done` : `Your suggestion is closed`,
              [
                hello,
                fixed
                  ? "Thank you for your suggestion. It is now in the Dashboard, as described below."
                  : "Thank you for your suggestion. MARGEN closed it, and says why below. You can reopen it in the Dashboard.",
              ],
              [
                ["Suggestion", d.bug_title],
                [fixed ? "What was done" : "Why it's closed", d.resolution],
                ["Added in version", d.fixed_in],
              ],
              { label: "Open your suggestion", url: open(`bugs/${d.bug_number ?? d.bug_report_id}`) },
            ),
          };
        return {
          subject: fixed ? `Fixed: ${d.bug_title}` : `Your bug report is closed: ${d.bug_title}`,
          ...page(
            fixed ? `Your bug report is fixed` : `Your bug report is closed`,
            [
              hello,
              fixed
                ? "Thank you for reporting this. It is fixed. If you still see the problem, reopen the report in the Dashboard."
                : "Thank you for reporting this. MARGEN closed the report, and says why below. If you think it still needs a fix, reopen it in the Dashboard.",
            ],
            [
              ["Bug", d.bug_title],
              [fixed ? "What was fixed" : "Why it's closed", d.resolution],
              ["Fixed in version", d.fixed_in],
            ],
            { label: "Open your bug report", url: open(`bugs/${d.bug_number ?? d.bug_report_id}`) },
          ),
        };
      }
    }
  })();
  return email.sample ? { ...message, subject: `[Sample] ${message.subject}` } : message;
}

const isoDay = (date: Date) => date.toISOString().slice(0, 10);

// The made-up details of sample emails and previews. Each kind uses the ones it needs.
export function sampleDetails(today = new Date()): Details {
  return {
    margen_order_id: "SAMPLE-001",
    factory_order_id: "F-1001",
    order_status: "sent_to_factory",
    pieces: 48,
    addons: "Racer Jerseys: Name print",
    items: [
      { name: "RACER Tank · Men", code: "MTK", size: "M", quantity: 20, custom_name: null },
      { name: "RACER Tank · Men", code: "MTK", size: "L", quantity: 1, custom_name: "KAI" },
      { name: "RACER Tank · Men", code: "MTK", size: "L", quantity: 7, custom_name: null },
      { name: "RACER Hoodie · Women", code: "WHD", size: "S", quantity: 20, custom_name: null },
    ],
    estimated_ship_date: isoDay(new Date(today.getTime() + 14 * 24 * 60 * 60 * 1000)),
    actual_ship_date: isoDay(today),
    shipping_method: "DHL Express",
    tracking_number: "https://www.dhl.com/track?id=SAMPLE001",
    factory_name: "Sample Factory",
    organization_name: "Sample Rowing Club",
    contact_name: "Alex Sample",
    email: "alex@example.com",
    phone: "+33 6 00 00 00 00",
    country: "France",
    notes: "This is a sample email. Nothing was ordered or requested.",
    athlete_id: null,
    order_id: null,
    athlete_name: "Sam Sample",
    body: "This is a sample email. No note was added.",
    written_by: "Alex Sample",
    task_id: null,
    task_number: null,
    task_title: "Send the size chart for SAMPLE-001",
    design_version: "V2",
    design_files: "Jersey front.pdf\nJersey back.pdf",
    design_message: "The logo is bigger, as you asked.",
    design_note: "Could the stripes be a little wider?",
    sent_by: "Dan Designer",
    decided_by: "Sam Taylor",
    assignee_name: "Sam Sample",
    due_date: isoDay(new Date(today.getTime() + 3 * 24 * 60 * 60 * 1000)),
    meeting_id: null,
    meeting_title: "Catch-up",
    starts_at: `${isoDay(new Date(today.getTime() + 2 * 24 * 60 * 60 * 1000))}T15:00:00Z`,
    ends_at: `${isoDay(new Date(today.getTime() + 2 * 24 * 60 * 60 * 1000))}T15:30:00Z`,
    time_zone: "UTC",
    sequence: 0,
    was_accepted: 1,
    proposer_name: "Alex Sample",
    proposer_email: "alex@example.com",
    invitee_name: "Sam Sample",
    invitee_email: "sam@example.com",
    meeting_kind: "call",
    place: null,
    call_link: "https://teams.microsoft.com/l/meetup-join/sample",
    is_proposer: false,
    answers: "Jo Sample: no answer yet\nSam Sample: accepted",
    answered_by: "Sam Sample",
    attendees: [{ name: "Sam Sample", email: "sam@example.com" }],
    with_name: "Alex Sample, Jo Sample",
    cancelled_by: "Alex Sample",
    bug_report_id: null,
    bug_number: null,
    bug_title: "The Save button does nothing",
    bug_status: "fixed",
    description: "This is a sample email. No bug was reported.",
    page: "Custom Orders › New",
    reporter_name: "Alex Sample",
    reporter_role: "club",
    resolution: "This is a sample email. Nothing was fixed.",
    fixed_in: "1.2.0",
    files: "Job sheet SAMPLE-001.pdf",
    added: "job_sheet",
    order_document: "job_sheet",
    added_by: "Alex Sample",
    event_id: null,
    event_name: "Sample Va'a Race",
    event_date: "Mar 14, 2027",
    event_place: "Tahiti, French Polynesia",
    added_by_role: "Club",
    project_id: null,
    project_name: "2027 team kit launch",
    project_status: "active",
    owner_name: "Alex Sample",
    open_tasks: "Send the size chart (Sam Sample), due Jan 8\nApprove the artwork (Alex Sample)",
    where_kind: "project",
    where_name: "2027 team kit launch",
    path: "dashboard",
    social_post_id: null,
    post_title: "New jersey launch",
    post_date: "Fri, Jan 8, 2027, 18:00 (Hong Kong time)",
    post_options: null,
    created_by: "Alex Sample",
  };
}
