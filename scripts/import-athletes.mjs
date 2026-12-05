// Imports MARGEN's athletes spreadsheet (the DETAILS sheet of OCEAN ATHLETES_DETAILS.xlsx) into MARGEN TEST or PROD:
//
//   npm run import:athletes -- <file.xlsx> test|prod [--dry-run]
//
// Each row is matched to an athlete by first and last name (ignoring case); a match is updated, anyone else added.
// Only what the spreadsheet says is written: an empty cell keeps what the app already has. Clubs are kept as names,
// like sponsors. The Note column becomes a note on the athlete, once (running it again adds nothing twice), without
// emailing anyone.
//
// The columns: REGION ("USA - Hawaii" or a country), NAME (first name, then last name), DOB (DD/MM/YYYY), CLUB and
// SPONSORS (one per line), SIZE (TOP), SIZE (BOTTOM), PREFERRED NAME ON JERSEY, PREFERRED COLORS ON JERSEY,
// DELIVERY ADDRESS, PHONE, Email, Note.
//
// --dry-run reads the file and the project and says what it would do, changing nothing. TEST uses
// SUPABASE_ACCESS_TOKEN, PROD SUPABASE_PROD_ACCESS_TOKEN, both from .env.local. It checks it's talking to the right
// project (only PROD has the OnLeadCreated webhook) and writes everything in one transaction.
import { readFileSync } from "node:fs";
import XLSX from "xlsx";

const PROJECTS = { test: "qutuktsinfzkvvvatgwj", prod: "bndicnojuvuknmmpgjgw" };
const ENV_FILE = new URL("../.env.local", import.meta.url);
const SIZES = ["XS", "S", "M", "L", "XL", "2XL", "3XL", "2", "4", "6", "8", "10", "12", "14", "16"];

const [file, where, flag] = process.argv.slice(2);
if (!file || !PROJECTS[where] || (flag && flag !== "--dry-run")) {
  console.error("Usage: npm run import:athletes -- <file.xlsx> test|prod [--dry-run]");
  process.exit(1);
}
const dryRun = flag === "--dry-run";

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
const tokenName = where === "prod" ? "SUPABASE_PROD_ACCESS_TOKEN" : "SUPABASE_ACCESS_TOKEN";
const token = envValue(tokenName);
if (!token) {
  console.error(`No ${tokenName} in .env.local.`);
  process.exit(1);
}

async function run(query) {
  const response = await fetch(`https://api.supabase.com/v1/projects/${PROJECTS[where]}/database/query`, {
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
  if (!response.ok) throw new Error(`${response.status}: ${typeof body === "string" ? body : (body?.message ?? JSON.stringify(body))}`);
  return body;
}
const literal = (value) => (value === null || value === undefined ? "null" : `'${String(value).replace(/'/g, "''")}'`);

// The spreadsheet, as one object per athlete.
const clean = (v) => (v === null || v === undefined ? null : String(v).replace(/\r/g, "").trim() || null);
const list = (v) => (clean(v) ?? "").split("\n").map((s) => s.trim()).filter(Boolean);
const header = (h) => String(h).replace(/\s+/g, " ").trim().toUpperCase();

function birthDate(v) {
  if (v === null || v === undefined || v === "") return null;
  if (typeof v === "number") {
    const d = XLSX.SSF.parse_date_code(v);
    return `${d.y}-${String(d.m).padStart(2, "0")}-${String(d.d).padStart(2, "0")}`;
  }
  const m = String(v).trim().match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  return m ? `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}` : null;
}

function place(region) {
  const r = clean(region);
  if (!r) return { country: null, state: null };
  const usa = r.match(/^USA\s*-\s*(.+)$/i);
  return usa ? { country: "United States", state: usa[1].trim() } : { country: r, state: null };
}

const workbook = XLSX.read(readFileSync(file));
const sheet = workbook.Sheets.DETAILS ?? workbook.Sheets[workbook.SheetNames[0]];
const [heads, ...data] = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: null });
const col = (name) => heads.findIndex((h) => h !== null && header(h).startsWith(name));
const at = {
  region: col("REGION"),
  name: col("NAME"),
  dob: col("DOB"),
  club: col("CLUB"),
  sponsors: col("SPONSORS"),
  top: col("SIZE (TOP)"),
  bottom: col("SIZE (BOTTOM)"),
  jerseyName: col("PREFERRED NAME"),
  jerseyColors: col("PERFERRED COLORS") >= 0 ? col("PERFERRED COLORS") : col("PREFERRED COLORS"),
  address: col("DELIVERY ADDRESS"),
  phone: col("PHONE"),
  email: col("EMAIL"),
  note: col("NOTE"),
};
const missing = Object.entries(at).filter(([, i]) => i < 0).map(([k]) => k);
if (missing.length) {
  console.error(`The spreadsheet has no column for: ${missing.join(", ")}.`);
  process.exit(1);
}

const warnings = [];
const athletes = data
  .filter((r) => clean(r[at.name]))
  .map((r) => {
    const [first, ...rest] = clean(r[at.name]).split(/\s+/);
    const top = clean(r[at.top])?.toUpperCase() ?? null;
    if (top && !SIZES.includes(top)) warnings.push(`${clean(r[at.name])}: top size "${top}" isn't one of the app's sizes, so it's left out.`);
    return {
      first_name: first,
      last_name: rest.join(" "),
      ...place(r[at.region]),
      date_of_birth: birthDate(r[at.dob]),
      clubs: list(r[at.club]),
      sponsors: list(r[at.sponsors]),
      top_size: top && SIZES.includes(top) ? top : null,
      bottom_size: clean(r[at.bottom]),
      jersey_name: clean(r[at.jerseyName]),
      jersey_colors: clean(r[at.jerseyColors])?.replace(/\n/g, " ") ?? null,
      delivery_address: clean(r[at.address]),
      phone: clean(r[at.phone]),
      email: clean(r[at.email])?.toLowerCase() ?? null,
      note: clean(r[at.note]),
    };
  });

const webhook = await run("select count(*)::int as n from pg_trigger where tgname = 'OnLeadCreated'");
if ((webhook[0].n > 0) !== (where === "prod")) {
  console.error(`This doesn't look like MARGEN ${where.toUpperCase()} (the OnLeadCreated webhook says otherwise). Nothing was changed.`);
  process.exit(1);
}

const rows = athletes.map((a) => `(${literal(JSON.stringify(a))}::jsonb)`).join(",\n  ");
const sql = `
begin;
create temp table sheet on commit drop as
select row_number() over () as n, j from (values
  ${rows}
) v(j);

-- Each row's athlete: the one with that name (on their contact), or a new one with a new contact.
create temp table matched on commit drop as
select s.n, s.j, x.id, x.contact_id
from sheet s
left join lateral (
  select a.id, a.contact_id from public.athletes a join public.contacts c on c.id = a.contact_id
  where lower(c.first_name) = lower(s.j->>'first_name') and lower(c.last_name) = lower(s.j->>'last_name')
  order by a.created_at limit 1
) x on true;
create temp table added on commit drop as select n from matched where id is null;
update matched set id = gen_random_uuid(), contact_id = gen_random_uuid() where id is null;
insert into public.contacts (id, first_name, last_name)
select m.contact_id, m.j->>'first_name', m.j->>'last_name' from matched m where m.n in (select n from added);
insert into public.athletes (id, contact_id)
select m.id, m.contact_id from matched m where m.n in (select n from added);

-- What the spreadsheet says; an empty cell keeps what's there. The address's first line is address line 1, the
-- rest (joined with commas) line 2.
update public.contacts c set
  state = coalesce(m.j->>'state', c.state),
  country = coalesce(m.j->>'country', c.country),
  address_line1 = case when addr.lines[1] is not null then addr.lines[1] else c.address_line1 end,
  address_line2 = case when addr.lines[1] is not null then nullif(array_to_string(addr.lines[2:], ', '), '') else c.address_line2 end,
  phone = coalesce(m.j->>'phone', c.phone),
  email = coalesce(m.j->>'email', c.email)
from matched m
cross join lateral (
  select array(select btrim(l, ' ' || chr(13)) from regexp_split_to_table(coalesce(m.j->>'delivery_address', ''), chr(10)) l
               where btrim(l, ' ' || chr(13)) <> '') as lines
) addr
where c.id = m.contact_id;

update public.athletes a set
  date_of_birth = coalesce((m.j->>'date_of_birth')::date, a.date_of_birth),
  clubs = case when jsonb_array_length(m.j->'clubs') > 0 then array(select jsonb_array_elements_text(m.j->'clubs')) else a.clubs end,
  sponsors = case when jsonb_array_length(m.j->'sponsors') > 0 then array(select jsonb_array_elements_text(m.j->'sponsors')) else a.sponsors end,
  top_size = coalesce(m.j->>'top_size', a.top_size),
  bottom_size = coalesce(m.j->>'bottom_size', a.bottom_size),
  jersey_name = coalesce(m.j->>'jersey_name', a.jersey_name),
  jersey_colors = coalesce(m.j->>'jersey_colors', a.jersey_colors)
from matched m where a.id = m.id;

-- The Note column, once per athlete, emailing nobody.
create temp table imported_notes on commit drop as select id from public.notes where false;
with x as (
  insert into public.notes (athlete_id, body)
  select m.id, m.j->>'note' from matched m
  where m.j->>'note' is not null
    and not exists (select 1 from public.notes n where n.athlete_id = m.id and n.body = m.j->>'note')
  returning id
) insert into imported_notes select id from x;
delete from public.email_outbox where note_id in (select id from imported_notes);

select (select count(*) from added)::int as athletes_added,
       (select count(*) from matched)::int - (select count(*) from added)::int as athletes_updated,
       (select count(*) from imported_notes)::int as notes_added,
       (select count(*) from matched m join public.athletes a on a.id = m.id where cardinality(a.clubs) > 0)::int as with_clubs;
${dryRun ? "rollback;" : "commit;"}
`;

const [result] = await run(sql);
console.log(`${dryRun ? "Dry run on" : "Imported into"} MARGEN ${where.toUpperCase()}: ${athletes.length} athletes in the spreadsheet.`);
console.log(`  ${result.athletes_added} added, ${result.athletes_updated} updated (matched by name).`);
console.log(`  ${result.with_clubs} with clubs, ${result.notes_added} notes added.`);
for (const w of warnings) console.log(`  Note: ${w}`);
if (dryRun) console.log("Nothing was changed.");
