// Creates, or brings back to how they should be, one sign-in account per access level on MARGEN TEST, so every change
// can be tried signed in as the person it's for:
//
//   npm run seed:test-accounts
//
//   test-factory@margen-test.invalid     Factory, linked to the first factory on TEST
//   test-club@margen-test.invalid        Club, linked to the first organization on TEST
//   test-dealer@margen-test.invalid      Dealer
//   test-athlete@margen-test.invalid     Athlete, linked to the first athlete on TEST
//   test-marketing@margen-test.invalid   Marketing
//   test-designer@margen-test.invalid    Designer
//
// They all share one password, TEST_ACCOUNTS_PASSWORD in .env.local (git ignores it); if it isn't there, one is made
// up and added. Running it again resets each account's password, access level, link, name and disabled state, so
// it's safe to run whenever someone has changed them. The accounts are written straight into the database, so no
// welcome email goes out.
//
// Only ever runs on MARGEN TEST, with the same access token and checks as the access tests (run-access-tests.mjs).
import { appendFileSync, readFileSync } from "node:fs";
import { randomBytes } from "node:crypto";

const TEST_PROJECT = "qutuktsinfzkvvvatgwj";
const ENV_FILE = new URL("../.env.local", import.meta.url);
const ACCOUNTS = [
  ["factory", "Factory"],
  ["club", "Club"],
  ["dealer", "Dealer"],
  ["athlete", "Athlete"],
  ["marketing", "Marketing"],
  ["designer", "Designer"],
];

function envValue(name) {
  if (process.env[name]) return process.env[name].trim();
  try {
    const line = readFileSync(ENV_FILE, "utf8")
      .split(/\r?\n/)
      .find((l) => l.startsWith(`${name}=`));
    return line?.slice(name.length + 1).trim().replace(/^["']|["']$/g, "") || null;
  } catch {
    return null;
  }
}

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
const literal = (value) => `'${String(value).replace(/'/g, "''")}'`;

const token = envValue("SUPABASE_ACCESS_TOKEN");
if (!token) {
  console.error("No Supabase access token: add SUPABASE_ACCESS_TOKEN=... to .env.local (see the README's Access tests).");
  process.exit(1);
}
const guard = await run(token, "select count(*)::int as webhooks from pg_trigger where tgname = 'OnLeadCreated'");
if (!guard.ok) {
  console.error(`Couldn't reach MARGEN TEST (${guard.status}): ${message(guard.body)}`);
  process.exit(1);
}
if (guard.body?.[0]?.webhooks !== 0) {
  console.error("This project has the PROD-only OnLeadCreated webhook, so it isn't MARGEN TEST. Nothing was changed.");
  process.exit(1);
}

let password = envValue("TEST_ACCOUNTS_PASSWORD");
if (!password) {
  // Letters and digits only, so it's easy to type; long enough to be safe on a test project.
  password = randomBytes(18).toString("base64").replace(/[^A-Za-z0-9]/g, "").slice(0, 16) + "7a";
  const current = readFileSync(ENV_FILE, "utf8");
  appendFileSync(ENV_FILE, `${current.endsWith("\n") || current === "" ? "" : "\r\n"}TEST_ACCOUNTS_PASSWORD=${password}\r\n`);
  console.log("Made up a password for the test accounts and saved it as TEST_ACCOUNTS_PASSWORD in .env.local.");
}

const rows = ACCOUNTS.map(([role, label]) => `(${literal(`test-${role}@margen-test.invalid`)}, ${literal(role)}, ${literal(label)})`).join(",\n    ");
const sql = `
begin;
create temp table wanted (email text, role text, label text) on commit drop;
insert into wanted values
    ${rows};

-- New accounts: a confirmed email and password sign-in, as Supabase Auth makes them.
insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data,
                        raw_user_meta_data, created_at, updated_at, confirmation_token, recovery_token,
                        email_change_token_new, email_change, email_change_token_current, reauthentication_token)
select '00000000-0000-0000-0000-000000000000', gen_random_uuid(), 'authenticated', 'authenticated', w.email,
       extensions.crypt(${literal(password)}, extensions.gen_salt('bf')), now(),
       '{"provider":"email","providers":["email"]}', '{}', now(), now(), '', '', '', '', '', ''
from wanted w
where not exists (select 1 from auth.users u where u.email = w.email);

insert into auth.identities (provider_id, user_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
select u.id::text, u.id, jsonb_build_object('sub', u.id::text, 'email', u.email, 'email_verified', true), 'email', now(), now(), now()
from auth.users u join wanted w on w.email = u.email
where not exists (select 1 from auth.identities i where i.user_id = u.id and i.provider = 'email');

-- Every account, new or old: the shared password, signed in normally, not banned.
update auth.users u set encrypted_password = extensions.crypt(${literal(password)}, extensions.gen_salt('bf')),
       banned_until = null, updated_at = now()
from wanted w where w.email = u.email;

update public.profiles p
set role = w.role,
    first_name = 'Test',
    last_name = w.label,
    factory_id = case when w.role = 'factory' then (select id from public.factories order by created_at, name limit 1) end,
    organization_id = case when w.role = 'club' then (select id from public.organizations order by created_at, name limit 1) end,
    athlete_id = case when w.role = 'athlete' then (select a.id from public.athletes a join public.contacts c on c.id = a.contact_id order by a.created_at, c.last_name, c.first_name limit 1) end,
    disabled_at = null,
    must_change_password = false
from wanted w where w.email = p.email;

commit;

select p.email, p.role, f.name as factory, o.name as organization, ac.first_name || ' ' || ac.last_name as athlete
from public.profiles p
left join public.factories f on f.id = p.factory_id
left join public.organizations o on o.id = p.organization_id
left join public.athletes a on a.id = p.athlete_id
left join public.contacts ac on ac.id = a.contact_id
where p.email in (${ACCOUNTS.map(([role]) => literal(`test-${role}@margen-test.invalid`)).join(", ")})
order by p.email;
`;
const result = await run(token, sql);
if (!result.ok) {
  console.error(`The test accounts weren't set up (${result.status}): ${message(result.body)}`);
  process.exit(1);
}
const accounts = Array.isArray(result.body) ? result.body : [];
for (const a of accounts) console.log(`${a.email.padEnd(38)} ${a.role.padEnd(10)} ${a.factory ?? a.organization ?? a.athlete ?? ""}`);
if (accounts.length !== ACCOUNTS.length) {
  console.error(`Expected ${ACCOUNTS.length} accounts, found ${accounts.length}.`);
  process.exit(1);
}
console.log("All set on MARGEN TEST. The password is TEST_ACCOUNTS_PASSWORD in .env.local.");
