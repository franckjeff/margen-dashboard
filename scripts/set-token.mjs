// Asks for a Supabase personal access token, checks it can reach the project, and saves it in .env.local (which
// git ignores), replacing the old one. The token is typed hidden and never printed.
//
//   npm run set:token -- prod    saves SUPABASE_PROD_ACCESS_TOKEN, used to deploy functions to MARGEN PROD
//   npm run set:token -- test    saves SUPABASE_ACCESS_TOKEN, used for MARGEN TEST and the access tests
//
// Where PowerShell won't run npm ("running scripts is disabled"), run it with node: node scripts/set-token.mjs prod
//
// Create the token in the Supabase dashboard: Account, Access Tokens.
import { existsSync, readFileSync, writeFileSync } from "node:fs";

const TARGETS = {
  prod: { name: "SUPABASE_PROD_ACCESS_TOKEN", project: "bndicnojuvuknmmpgjgw", label: "MARGEN PROD" },
  test: { name: "SUPABASE_ACCESS_TOKEN", project: "qutuktsinfzkvvvatgwj", label: "MARGEN TEST" },
};
const where = process.argv[2] ?? "prod";
const target = TARGETS[where];
if (!target) {
  console.error('Say which token: "prod" or "test", e.g.: npm run set:token -- prod');
  process.exit(1);
}
if (!process.stdin.isTTY) {
  console.error("Run this in a terminal, so the token can be typed hidden.");
  process.exit(1);
}

// Reads one line with nothing shown on screen. Pasting works too.
function askHidden(question) {
  return new Promise((resolve) => {
    process.stdout.write(question);
    const stdin = process.stdin;
    stdin.setRawMode(true);
    stdin.resume();
    stdin.setEncoding("utf8");
    let value = "";
    const onData = (chunk) => {
      for (const ch of chunk) {
        if (ch === "\r" || ch === "\n") {
          stdin.setRawMode(false);
          stdin.pause();
          stdin.off("data", onData);
          process.stdout.write("\n");
          resolve(value.trim());
          return;
        }
        if (ch === "\u0003") {
          process.stdout.write("\nCancelled. Nothing was saved.\n");
          process.exit(1);
        }
        if (ch === "\u007f" || ch === "\b") value = value.slice(0, -1);
        else value += ch;
      }
    };
    stdin.on("data", onData);
  });
}

const token = await askHidden(`Paste the Supabase access token for ${target.label} (it won't show), then press Enter: `);
if (!token) {
  console.error("No token typed. Nothing was saved.");
  process.exit(1);
}

// Check the token works for this project before saving it.
const res = await fetch(`https://api.supabase.com/v1/projects/${target.project}`, { headers: { Authorization: `Bearer ${token}` } });
if (!res.ok) {
  console.error(`Supabase refused this token for ${target.label} (status ${res.status}). Nothing was saved.`);
  process.exit(1);
}

// Replace the line if it's there, or add it; every other line of .env.local stays as it is.
const file = new URL("../.env.local", import.meta.url);
const lines = existsSync(file) ? readFileSync(file, "utf8").split(/\r?\n/) : [];
while (lines.length && lines[lines.length - 1] === "") lines.pop();
const at = lines.findIndex((l) => l.startsWith(`${target.name}=`));
if (at >= 0) lines[at] = `${target.name}=${token}`;
else lines.push(`${target.name}=${token}`);
writeFileSync(file, lines.join("\n") + "\n");
console.log(`Saved: ${target.name} in .env.local ${at >= 0 ? "(replaced the old one)" : "(added)"}. It works for ${target.label}.`);
