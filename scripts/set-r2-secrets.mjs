// Saves the Cloudflare R2 keys for picture storage as secrets of a Supabase project, where the files edge function
// reads them. Nothing is written on this computer, and what you paste is never printed.
//
//   node scripts/set-r2-secrets.mjs test    for MARGEN TEST, bucket margen-files-test
//   node scripts/set-r2-secrets.mjs prod    for MARGEN PROD, bucket margen-files-prod
//
// In Cloudflare: R2, then Manage API tokens, then Create API token, with Object Read & Write on the two buckets. It
// shows an Access Key ID and a Secret Access Key; the Account ID is on the R2 overview page.
//
// Uses the Supabase access token from .env.local (SUPABASE_ACCESS_TOKEN for TEST, SUPABASE_PROD_ACCESS_TOKEN for PROD
// when there is one), the same as npm run deploy:function.
import { readFileSync } from "node:fs";

const TARGETS = {
  test: { project: "qutuktsinfzkvvvatgwj", label: "MARGEN TEST", bucket: "margen-files-test" },
  prod: { project: "bndicnojuvuknmmpgjgw", label: "MARGEN PROD", bucket: "margen-files-prod" },
};
const where = process.argv[2];
const target = TARGETS[where];
if (!target) {
  console.error('Say which project: "test" or "prod", e.g.: node scripts/set-r2-secrets.mjs test');
  process.exit(1);
}
if (!process.stdin.isTTY) {
  console.error("Run this in a terminal, so the keys can be typed hidden.");
  process.exit(1);
}

function envValue(name) {
  if (process.env[name]) return process.env[name].trim();
  try {
    const line = readFileSync(new URL("../.env.local", import.meta.url), "utf8")
      .split(/\r?\n/)
      .find((l) => l.startsWith(`${name}=`));
    return line?.slice(name.length + 1).trim().replace(/^["']|["']$/g, "") || null;
  } catch {
    return null;
  }
}
const supabaseToken = (where === "prod" && envValue("SUPABASE_PROD_ACCESS_TOKEN")) || envValue("SUPABASE_ACCESS_TOKEN");
if (!supabaseToken) {
  console.error("No Supabase access token in .env.local: run node scripts/set-token.mjs first.");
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

console.log(`Picture storage for ${target.label}, bucket ${target.bucket}. Each answer stays hidden.`);
const account = await askHidden("Cloudflare Account ID: ");
const keyId = await askHidden("R2 Access Key ID: ");
const secret = await askHidden("R2 Secret Access Key: ");
if (!/^[0-9a-f]{32}$/i.test(account) || !keyId || !secret) {
  console.error("Something is missing or the Account ID doesn't look right (32 letters and digits). Nothing was saved.");
  process.exit(1);
}

const res = await fetch(`https://api.supabase.com/v1/projects/${target.project}/secrets`, {
  method: "POST",
  headers: { Authorization: `Bearer ${supabaseToken}`, "Content-Type": "application/json" },
  body: JSON.stringify([
    { name: "R2_ACCOUNT_ID", value: account },
    { name: "R2_ACCESS_KEY_ID", value: keyId },
    { name: "R2_SECRET_ACCESS_KEY", value: secret },
    { name: "R2_BUCKET", value: target.bucket },
  ]),
});
if (!res.ok) {
  console.error(`Supabase didn't save them (status ${res.status}). Check the access token works for ${target.label}.`);
  process.exit(1);
}
console.log(`Saved the R2 keys on ${target.label}. The files function uses them from now on.`);
