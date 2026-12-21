// Every kind of account (access level), and what the app needs to know about each, in one place. Adding or changing a
// role starts here. What each role may see and change is decided by the database's access rules; the menu (PAGES in
// constants.ts) only shows the pages those rules open to it.
//
// The rest must match this list, and src/lib/roles.test.ts checks they do:
//   - the profiles.role check in the newest migration that sets it (supabase/migrations/);
//   - ROLES in supabase/functions/create-user/index.ts (the levels an admin may give a new account);
//   - ROLES in supabase/functions/send-emails/templates.ts (the labels in bug report emails).

// The release notes and guides written for factory and club users, besides admins' own.
export type Audience = "admin" | "factory" | "club";
// The release notes written for each kind of account: the audiences, and Marketing's, Athletes' and Designers'.
export type NotesFor = Audience | "marketing" | "athlete" | "designer";
// The User guide each role reads: one of the audiences, or Marketing's, Athletes', Dealers' or Designers'.
export type GuideFor = Audience | "marketing" | "athlete" | "dealer" | "designer";

export type Link = "factory" | "organization" | "athlete";

type RoleSettings = {
  // How the app names it.
  label: string;
  // What the account must be linked to on the Users page: its factory, its organization, its athlete, or nothing.
  link: Link | null;
  // The User guide it reads.
  guide: GuideFor;
  // The release notes it reads on What's new, or null for none yet (What's new isn't in its menu).
  releaseNotes: NotesFor | null;
};

export const ROLES = {
  admin: { label: "Admin", link: null, guide: "admin", releaseNotes: "admin" },
  factory: { label: "Factory", link: "factory", guide: "factory", releaseNotes: "factory" },
  club: { label: "Club", link: "organization", guide: "club", releaseNotes: "club" },
  dealer: { label: "Dealer", link: null, guide: "dealer", releaseNotes: null },
  athlete: { label: "Athlete", link: "athlete", guide: "athlete", releaseNotes: "athlete" },
  marketing: { label: "Marketing", link: null, guide: "marketing", releaseNotes: "marketing" },
  designer: { label: "Designer", link: null, guide: "designer", releaseNotes: "designer" },
} as const satisfies Record<string, RoleSettings>;

export type Role = keyof typeof ROLES;
// In the order above, which is the order lists and menus show them in.
export const ALL_ROLES = Object.keys(ROLES) as Role[];
export const ROLE_LABELS = Object.fromEntries(ALL_ROLES.map((r) => [r, ROLES[r].label])) as Record<Role, string>;

export const roleLink = (role: Role): Link | null => ROLES[role].link;

// Admin Automation and Marketing Automation: the access levels for accounts that automations sign in with. Each has
// exactly its role's access, because it IS that role (profiles.role), with profiles.automation set: every access rule
// that names admin or marketing covers it too, so the two can never drift apart. Only the name shown differs.
export const AUTOMATION_ROLES = ["admin", "marketing"] as const satisfies readonly Role[];
type AutomationRole = (typeof AUTOMATION_ROLES)[number];
export type AccessLevel = Role | `${AutomationRole}_automation`;
export const takesAutomation = (role: Role): role is AutomationRole => (AUTOMATION_ROLES as readonly Role[]).includes(role);
export const ACCESS_LEVEL_LABELS = {
  ...ROLE_LABELS,
  admin_automation: "Admin Automation",
  marketing_automation: "Marketing Automation",
} as const satisfies Record<AccessLevel, string>;
// Every level, each automation one just after the role it copies.
export const ALL_ACCESS_LEVELS: AccessLevel[] = ALL_ROLES.flatMap((r): AccessLevel[] => (takesAutomation(r) ? [r, `${r}_automation`] : [r]));
// An account's level, from its role and automation mark.
export const accessLevelOf = ({ role, automation }: { role: Role; automation?: boolean | null }): AccessLevel =>
  automation && takesAutomation(role) ? `${role}_automation` : role;
// The role and automation mark to save for a level.
export const fromAccessLevel = (level: AccessLevel): { role: Role; automation: boolean } =>
  level.endsWith("_automation") ? { role: level.replace(/_automation$/, "") as Role, automation: true } : { role: level as Role, automation: false };
