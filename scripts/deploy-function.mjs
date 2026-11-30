// Deploys one of the edge functions in supabase/functions/ to MARGEN TEST or MARGEN PROD, straight from the repo.
//
//   npm run deploy:function -- send-emails test
//   npm run deploy:function -- send-emails prod
//
// Uses the Supabase command-line tool, which bundles the function on Supabase's servers (no Docker needed). Every
// function checks who is calling it itself, so each is deployed with "Verify JWT" off. Deploy to TEST first, try it,
// then PROD.
//
// Needs the same Supabase personal access token as the access tests: SUPABASE_ACCESS_TOKEN in the environment or as a
// line in .env.local, which git ignores. It's handed to the command-line tool and never printed.
import { existsSync, readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";

const PROJECTS = { test: "qutuktsinfzkvvvatgwj", prod: "bndicnojuvuknmmpgjgw" };

function accessToken() {
  if (process.env.SUPABASE_ACCESS_TOKEN) return process.env.SUPABASE_ACCESS_TOKEN.trim();
  try {
    const line = readFileSync(new URL("../.env.local", import.meta.url), "utf8")
      .split(/\r?\n/)
      .find((l) => l.startsWith("SUPABASE_ACCESS_TOKEN="));
    return line?.slice("SUPABASE_ACCESS_TOKEN=".length).trim().replace(/^["']|["']$/g, "") || null;
  } catch {
    return null;
  }
}

const [name, where] = process.argv.slice(2);
if (!name || !/^[a-z0-9-]+$/.test(name) || !existsSync(new URL(`../supabase/functions/${name}/index.ts`, import.meta.url))) {
  console.error("Name a function in supabase/functions/, then test or prod, e.g.: npm run deploy:function -- send-emails test");
  process.exit(1);
}
if (!PROJECTS[where]) {
  console.error('Say where to deploy it: "test" (MARGEN TEST) or "prod" (MARGEN PROD, live).');
  process.exit(1);
}
const token = accessToken();
if (!token) {
  console.error("No Supabase access token: add SUPABASE_ACCESS_TOKEN=... to .env.local (see the README's Access tests).");
  process.exit(1);
}

console.log(`Deploying ${name} to MARGEN ${where.toUpperCase()}…`);
const result = spawnSync(
  "npx",
  ["--yes", "supabase@2", "functions", "deploy", name, "--project-ref", PROJECTS[where], "--no-verify-jwt", "--use-api"],
  {
    cwd: new URL("..", import.meta.url),
    env: { ...process.env, SUPABASE_ACCESS_TOKEN: token },
    stdio: "inherit",
    shell: process.platform === "win32",
  },
);
process.exit(result.status ?? 1);
