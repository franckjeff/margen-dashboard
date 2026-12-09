// The kinds of email the app sends, as the Email pages name them.
// Must match the check constraints on email_outbox, and private.email_kinds() in the database.
export const KIND_LABELS: Record<string, string> = {
  order_assigned: "Order assigned (to the factory's default contact)",
  order_shipped: "Order shipped (to the club's default contact)",
  order_request: "New order request (to admins)",
  quote_request: "New quote request (to admins)",
  athlete_note_added: "Athlete note added (to admins)",
  order_note_from_factory: "Order note from the factory (to admins)",
  order_note_from_admin: "Order note from MARGEN (to the factory's default contact)",
  task_assigned: "Task assigned (to the admin or factory user it's for)",
  task_done: "Task done (to the admin who created it)",
  task_note_added: "Task note added (to the admin who created the task)",
  meeting_proposed: "Meeting proposed (to the admin it's proposed to)",
  meeting_accepted: "Meeting confirmed, with a calendar invite (to both admins)",
  meeting_declined: "Meeting declined (to the admin who proposed it)",
  meeting_cancelled: "Meeting cancelled (to the other admin, or both once it was confirmed)",
  bug_reported: "Bug reported (to admins)",
  bug_note_from_admin: "Bug report note from MARGEN (to the person who reported it)",
  bug_note_from_reporter: "Bug report note from the person who reported it (to admins)",
  bug_closed: "Bug report fixed or closed (to the person who reported it)",
  job_sheet_added: "Job sheet added by the factory (to admins)",
};
