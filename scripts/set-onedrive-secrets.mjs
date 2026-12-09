// Connects a Supabase project to the OneDrive that holds the order folders: checks the Microsoft app's keys can reach
// it, then saves them as secrets of the project, where the onedrive edge function reads them. Nothing is written on
// this computer, and the secret you paste is never printed.
//
//   node scripts/set-onedrive-secrets.mjs test    for MARGEN TEST: folder "MARGEN Dashboard TEST", made if missing
//   node scripts/set-onedrive-secrets.mjs prod    for MARGEN PROD: the real "MARGEN\SALES & MARKETING\CLIENTS" folder
//
// Before running it, register the app in Microsoft Entra with the Sites.Selected application permission and give it
// write access to the OneDrive (see "Order files in OneDrive" in the README). It asks for:
//   - the Directory (tenant) ID and the Application (client) ID, from the app's Overview page;
//   - the client secret's Value, from Certificates & secrets (shown once, when it's made);
//   - the OneDrive's web address, as the browser shows it: https://<company>-my.sharepoint.com/personal/<you>
//
// Uses the Supabase access token from .env.local (SUPABASE_ACCESS_TOKEN for TEST, SUPABASE_PROD_ACCESS_TOKEN for PROD
// when there is one), the same as npm run deploy:function.
import { readFileSync } from "node:fs";

const TARGETS = {
  test: { project: "qutuktsinfzkvvvatgwj", label: "MARGEN TEST", root: "MARGEN Dashboard TEST", create: true },
  prod: { project: "bndicnojuvuknmmpgjgw", label: "MARGEN PROD", root: "MARGEN/SALES & MARKETING/CLIENTS", create: false },
};
const where = process.argv[2];
const target = TARGETS[where];
if (!target) {
  console.error('Say which project: "test" or "prod", e.g.: node scripts/set-onedrive-secrets.mjs test');
  process.exit(1);
}
if (!process.stdin.isTTY) {
  console.error("Run this in a terminal, so the secret can be typed hidden.");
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

// Reads one line, shown or hidden. Pasting works too.
function ask(question, hidden = false) {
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
        if (ch === "\u007f" || ch === "\b") {
          if (value && !hidden) process.stdout.write("\b \b");
          value = value.slice(0, -1);
        } else {
          value += ch;
          if (!hidden) process.stdout.write(ch);
        }
      }
    };
    stdin.on("data", onData);
  });
}

const stop = (message) => {
  console.error(`${message} Nothing was saved.`);
  process.exit(1);
};
const GUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

console.log(`Order files for ${target.label}, in the folder "${target.root}". The secret stays hidden.`);
const tenant = await ask("Directory (tenant) ID: ");
const client = await ask("Application (client) ID: ");
const secret = await ask("Client secret Value: ", true);
const address = await ask("OneDrive web address: ");
if (!GUID.test(tenant) || !GUID.test(client)) stop("The tenant ID and the client ID should each look like 1a2b3c4d-....");
if (!secret) stop("The client secret is missing.");
if (GUID.test(secret)) stop("That's the secret's ID: paste its Value instead (the longer one, shown once when it's made).");
const site = address.match(/^https:\/\/([a-z0-9-]+-my\.sharepoint\.com)\/(personal\/[^/?#]+)/i);
if (!site) stop("The OneDrive address should look like https://<company>-my.sharepoint.com/personal/<you>.");

// A token for the app itself, as the edge function gets one.
const tokenRes = await fetch(`https://login.microsoftonline.com/${tenant}/oauth2/v2.0/token`, {
  method: "POST",
  body: new URLSearchParams({ client_id: client, client_secret: secret, scope: "https://graph.microsoft.com/.default", grant_type: "client_credentials" }),
});
const tokenBody = await tokenRes.json().catch(() => ({}));
if (!tokenRes.ok) {
  // Microsoft's reason, e.g. "AADSTS7000215: Invalid client secret provided." It never holds the secret.
  const reason = String(tokenBody.error_description ?? "").split(/\r?\n/)[0];
  stop(`Microsoft refused the app's keys (${tokenBody.error ?? tokenRes.status}${reason ? `: ${reason}` : ""}).`);
}
const graph = (path, init = {}) =>
  fetch(`https://graph.microsoft.com/v1.0${path}`, {
    ...init,
    headers: { Authorization: `Bearer ${tokenBody.access_token}`, "Content-Type": "application/json", ...init.headers },
  });

const driveRes = await graph(`/sites/${site[1]}:/${site[2]}:/drive?$select=id,name`);
if (!driveRes.ok)
  stop(`The app can't open that OneDrive (status ${driveRes.status}). Check the address, and that the app was given write access to it.`);
const drive = await driveRes.json();

const folderPath = target.root.split("/").map(encodeURIComponent).join("/");
let folderRes = await graph(`/drives/${drive.id}/root:/${folderPath}?$select=id,name`);
if (folderRes.status === 404 && target.create) {
  folderRes = await graph(`/drives/${drive.id}/root/children`, {
    method: "POST",
    body: JSON.stringify({ name: target.root, folder: {}, "@microsoft.graph.conflictBehavior": "fail" }),
  });
}
if (!folderRes.ok) stop(`The folder "${target.root}" isn't in that OneDrive, or the app can't write there (status ${folderRes.status}).`);

const res = await fetch(`https://api.supabase.com/v1/projects/${target.project}/secrets`, {
  method: "POST",
  headers: { Authorization: `Bearer ${supabaseToken}`, "Content-Type": "application/json" },
  body: JSON.stringify([
    { name: "ONEDRIVE_TENANT_ID", value: tenant },
    { name: "ONEDRIVE_CLIENT_ID", value: client },
    { name: "ONEDRIVE_CLIENT_SECRET", value: secret },
    { name: "ONEDRIVE_DRIVE_ID", value: drive.id },
    { name: "ONEDRIVE_ROOT", value: target.root },
  ]),
});
if (!res.ok) stop(`Supabase didn't save them (status ${res.status}). Check the access token works for ${target.label}.`);
console.log(`Connected ${target.label} to the folder "${target.root}" in that OneDrive. The onedrive function uses it from now on.`);
