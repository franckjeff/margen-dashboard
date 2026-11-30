// Runs the whole of supabase/tests/access_rules.sql on MARGEN TEST in one go, and says whether it passed.
//
//   npm run test:access
//   npm run test:access -- some-other-file.sql   (a trimmed copy, e.g. while looking into a failure)
//
// It sends the file to Supabase's Management API, which runs it like the SQL editor does. The file always ends with
// an error that holds the result ("ACCESS TESTS PASSED" or "ACCESS TESTS FAILED" with each failure), so nothing it
// does is kept. Exits 0 when every check passed, 1 otherwise.
//
// Needs a Supabase personal access token (supabase.com/dashboard/account/tokens) in SUPABASE_ACCESS_TOKEN, either in
// the environment or as a line SUPABASE_ACCESS_TOKEN=... in .env.local, which git ignores. The token is only sent to
// api.supabase.com and is never printed.
//
// Only ever runs on MARGEN TEST: the project is fixed here, and it stops if the PROD-only OnLeadCreated webhook exists.
import { readFileSync } from "node:fs";

const TEST_PROJECT = "qutuktsinfzkvvvatgwj";
const FILE = process.argv[2] ?? new URL("../supabase/tests/access_rules.sql", import.meta.url);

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

// Runs SQL on MARGEN TEST. Returns { ok, status, body } without throwing for database errors.
async function run(token, query) {
  const response = await fetch(`https://api.supabase.com/v1/projects/${TEST_PROJECT}/database/query`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ query }),
  });
  const text = await response.text();
  let body;
  try {
    body = JSON.parse(text);
  } catch {
    body = text;
  }
  return { ok: response.ok, status: response.status, body };
}

const message = (body) => (typeof body === "string" ? body : (body?.message ?? JSON.stringify(body)));

const token = accessToken();
if (!token) {
  console.error(
    "No Supabase access token. Make one at https://supabase.com/dashboard/account/tokens and add the line\n" +
      "SUPABASE_ACCESS_TOKEN=<the token> to .env.local (git ignores it), then run this again.",
  );
  process.exit(1);
}

// Make sure this is MARGEN TEST before running anything that writes, even though it's all undone.
const guard = await run(token, "select count(*)::int as webhooks from pg_trigger where tgname = 'OnLeadCreated'");
if (!guard.ok) {
  console.error(`Couldn't reach MARGEN TEST (${guard.status}): ${message(guard.body)}`);
  if (guard.status === 401) console.error("The access token may be wrong or expired.");
  process.exit(1);
}
if (guard.body?.[0]?.webhooks !== 0) {
  console.error("This project has the PROD-only OnLeadCreated webhook, so it isn't MARGEN TEST. Nothing was run.");
  process.exit(1);
}

const sql = readFileSync(FILE, "utf8");
const started = Date.now();
const result = await run(token, sql);
const seconds = ((Date.now() - started) / 1000).toFixed(1);
const text = message(result.body);
const verdict = text.match(/ACCESS TESTS (PASSED|FAILED)[\s\S]*?(?=\nCONTEXT:|$)/);

if (!verdict) {
  // The file didn't reach its report: a mistake in the file itself, or the database was unreachable.
  console.error(`The access tests didn't finish (${result.status}, ${seconds}s):\n${text}`);
  process.exit(1);
}
console.log(`${verdict[0].trim()}\n(MARGEN TEST, ${seconds}s)`);
process.exit(verdict[1] === "PASSED" ? 0 : 1);
