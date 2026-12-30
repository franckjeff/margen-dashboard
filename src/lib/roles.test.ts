import { PAGES, visiblePages } from "./constants";
import { ALL_ACCESS_LEVELS, ALL_ROLES, ROLE_LABELS, ROLES, accessLevelOf, fromAccessLevel } from "./roles";

// Everything outside src/lib/roles.ts that lists the roles must agree with it.
const raw = (files: Record<string, unknown>) => files as Record<string, string>;
const migrations = raw(import.meta.glob("../../supabase/migrations/*.sql", { query: "?raw", import: "default", eager: true }));
const createUser = raw(import.meta.glob("../../supabase/functions/create-user/index.ts", { query: "?raw", import: "default", eager: true }));
const templates = raw(import.meta.glob("../../supabase/functions/send-emails/templates.ts", { query: "?raw", import: "default", eager: true }));
const only = (files: Record<string, string>) => Object.values(files)[0] ?? "";
const quoted = (list: string) => [...list.matchAll(/["']([a-z_]+)["']/g)].map((m) => m[1]);

describe("My athlete page in the menu", () => {
  const has = (...args: Parameters<typeof visiblePages>) => visiblePages(...args).some((p) => p.name === "my-athlete");

  it("shows for every athlete, and for a Marketing user linked to an athlete, who keeps every Marketing page", () => {
    expect(has("athlete")).toBe(true);
    expect(has("marketing")).toBe(false);
    expect(has("marketing", "a1")).toBe(true);
    expect(visiblePages("marketing", "a1").filter((p) => p.name !== "my-athlete")).toEqual(visiblePages("marketing"));
  });

  it("stays away from every other role, linked or not", () => {
    for (const role of ALL_ROLES.filter((r) => r !== "athlete" && r !== "marketing")) expect(has(role, "a1")).toBe(false);
  });
});

describe("the roles", () => {
  it("are the ones the database allows, as the newest migration that sets profiles.role says", () => {
    let allowed: string[] | null = null;
    for (const file of Object.keys(migrations).sort()) {
      for (const match of migrations[file].matchAll(/check\s*\(\s*role\s+in\s*\(([^)]*)\)\s*\)/gi)) allowed = quoted(match[1]);
    }
    expect(allowed).not.toBeNull();
    expect([...allowed!].sort()).toEqual([...ALL_ROLES].sort());
  });

  it("are the levels the create-user function accepts, each with the link it needs", () => {
    const source = only(createUser);
    const list = source.match(/const ROLES = \[([^\]]*)\]/);
    expect(list).not.toBeNull();
    expect(quoted(list![1]).sort()).toEqual([...ALL_ROLES].sort());
    for (const role of ALL_ROLES) {
      const column = { factory: "factory_id", organization: "organization_id", athlete: "athlete_id" } as const;
      for (const link of ["factory", "organization", "athlete"] as const) {
        const required = source.includes(`role === "${role}" && !body.${column[link]}`);
        expect({ role, link, required }).toEqual({ role, link, required: ROLES[role].link === link });
      }
    }
  });

  it("have the same labels in emails as in the app", () => {
    const map = only(templates).match(/const ROLES: Record<string, string> = \{([^}]*)\}/);
    expect(map).not.toBeNull();
    const labels = Object.fromEntries([...map![1].matchAll(/([a-z_]+):\s*"([^"]+)"/g)].map((m) => [m[1], m[2]]));
    expect(labels).toEqual(ROLE_LABELS);
  });

  it("show What's new exactly to the roles that have release notes", () => {
    const page = PAGES.find((p) => p.name === "whats-new")!;
    expect([...page.roles].sort()).toEqual(ALL_ROLES.filter((r) => ROLES[r].releaseNotes !== null).sort());
  });

  it("all see the Dashboard, the User guide and Bug reports", () => {
    for (const name of ["dashboard", "guide", "bugs"]) {
      expect([...PAGES.find((p) => p.name === name)!.roles].sort()).toEqual([...ALL_ROLES].sort());
    }
  });
});

describe("the access levels", () => {
  it("are the roles, with Admin Automation and Marketing Automation just after the roles they copy", () => {
    expect(ALL_ACCESS_LEVELS.slice(0, 2)).toEqual(["admin", "admin_automation"]);
    expect(ALL_ACCESS_LEVELS.indexOf("marketing_automation")).toBe(ALL_ACCESS_LEVELS.indexOf("marketing") + 1);
    expect(ALL_ACCESS_LEVELS).toHaveLength(ALL_ROLES.length + 2);
  });

  it("save an automation level as its role, marked, and read it back", () => {
    expect(fromAccessLevel("admin_automation")).toEqual({ role: "admin", automation: true });
    expect(fromAccessLevel("marketing")).toEqual({ role: "marketing", automation: false });
    for (const level of ALL_ACCESS_LEVELS) expect(accessLevelOf(fromAccessLevel(level))).toBe(level);
    // Only Admin and Marketing have an automation level.
    expect(accessLevelOf({ role: "club", automation: true })).toBe("club");
  });
});
