// Load test, step 4: turns a run's results into a PDF report, using Microsoft Edge (or Chrome) to print it.
//
//   node supabase/tests/load_test/report.mjs <results.json>
//
// The PDF goes to load-test-reports/ (kept out of git), named after the run's date and size, and its path is printed.
// results.json, written by whoever ran the load test (see .claude/skills/run-load-test/SKILL.md):
// {
//   "orders": 20000,                                   sample orders tested
//   "started": "2026-11-30T09:00:00Z", "finished": "...",
//   "before": { "orders": 1, ... }, "after": { "orders": 1, ... },   TEST's counts before seeding and after cleanup
//   "timings": [ { "what": "...", "fastest_ms": 1.2, "slowest_ms": 1.5, "rows": 100, "requests": null, "note": null } ],
//   "findings": [ { "what": "...", "cause": "...", "fix": "..." } ],   the slow requests, explained
//   "notes": [ "..." ]                                 anything else to say, e.g. what was skipped
// }

import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const input = process.argv[2];
if (!input) {
  console.error("Usage: node supabase/tests/load_test/report.mjs <results.json>");
  process.exit(1);
}
const run = JSON.parse(readFileSync(input, "utf8"));

const BROWSERS = [
  "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
  "C:/Program Files/Microsoft/Edge/Application/msedge.exe",
  "C:/Program Files/Google/Chrome/Application/chrome.exe",
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
];
const browser = BROWSERS.find(existsSync);
if (!browser) {
  console.error("No Edge or Chrome found to print the PDF with.");
  process.exit(1);
}

// What people wait on: most requests should take under 100 ms; the report download, which loads page after page,
// is judged on its total.
const limits = (t) => (t.requests ? { watch: 1000, slow: 3000 } : { watch: 100, slow: 200 });
const rating = (t) => {
  if (t.slowest_ms == null) return "skipped";
  const { watch, slow } = limits(t);
  return t.slowest_ms > slow ? "slow" : t.slowest_ms > watch ? "watch" : "good";
};
const LABEL = { good: "Good", watch: "Watch", slow: "Slow", skipped: "Skipped" };

const escape = (text) => String(text ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const number = (n) => (n == null ? "–" : Number(n).toLocaleString("en-US"));
const ms = (n) => (n == null ? "–" : `${Number(n).toLocaleString("en-US", { maximumFractionDigits: 1 })} ms`);
const requests = (n) => `${number(n)} ${n === 1 ? "request" : "requests"}`;
const when = (iso) => (iso ? new Date(iso).toLocaleString("en-GB", { dateStyle: "long", timeStyle: "short" }) : "–");

const timings = run.timings ?? [];
const counts = { good: 0, watch: 0, slow: 0, skipped: 0 };
for (const t of timings) counts[rating(t)]++;
const slowest = timings.filter((t) => t.slowest_ms != null && !t.requests).sort((a, b) => b.slowest_ms - a.slowest_ms)[0];
const download = timings.find((t) => t.requests);
const tables = [...new Set([...Object.keys(run.before ?? {}), ...Object.keys(run.after ?? {})])];
const restored = tables.length > 0 && tables.every((k) => run.before?.[k] === run.after?.[k]);
const verdict =
  counts.slow > 0
    ? `${counts.slow} of ${timings.length - counts.skipped} requests are slow at this size.`
    : counts.watch > 0
      ? `Nothing is slow; ${counts.watch} ${counts.watch === 1 ? "request is" : "requests are"} worth watching.`
      : "Every request is quick at this size.";

const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>MARGEN load test</title>
<style>
  @page { size: A4; margin: 16mm 14mm; }
  body { font-family: "Segoe UI", system-ui, sans-serif; color: #1d2430; font-size: 10.5pt; line-height: 1.45; margin: 0; }
  h1 { font-size: 20pt; margin: 0 0 2pt; }
  h2 { font-size: 12.5pt; margin: 18pt 0 6pt; border-bottom: 1px solid #d9dee6; padding-bottom: 3pt; }
  .muted { color: #5c6675; }
  .summary { display: flex; gap: 8pt; margin: 12pt 0 4pt; }
  .tile { flex: 1; border: 1px solid #d9dee6; border-radius: 6pt; padding: 7pt 9pt; }
  .tile b { display: block; font-size: 15pt; }
  .verdict { font-size: 11.5pt; font-weight: 600; margin: 10pt 0 0; }
  table { width: 100%; border-collapse: collapse; font-size: 9.5pt; }
  th, td { text-align: left; padding: 4pt 6pt; border-bottom: 1px solid #e6e9ee; vertical-align: top; }
  th { background: #f3f5f8; font-weight: 600; }
  td.n, th.n { text-align: right; white-space: nowrap; }
  tr { page-break-inside: avoid; }
  h2 { page-break-after: avoid; }
  .keep { page-break-inside: avoid; }
  .pill { display: inline-block; padding: 1pt 7pt; border-radius: 9pt; font-size: 8.5pt; font-weight: 600; }
  .good { background: #e3f4e8; color: #1f6b3a; }
  .watch { background: #fff2d6; color: #8a5a00; }
  .slow { background: #fde3e1; color: #a12a1f; }
  .skipped { background: #eceff3; color: #5c6675; }
  .finding { border-left: 3pt solid #a12a1f; padding: 4pt 0 4pt 9pt; margin: 0 0 8pt; page-break-inside: avoid; }
  ul { margin: 4pt 0; padding-left: 16pt; }
  footer { margin-top: 18pt; font-size: 8.5pt; color: #5c6675; }
</style></head><body>
<h1>MARGEN load test</h1>
<div class="muted">MARGEN TEST · ${number(run.orders)} sample orders · ${escape(when(run.started))}</div>

<div class="summary">
  <div class="tile"><span class="muted">Sample orders</span><b>${number(run.orders)}</b></div>
  <div class="tile"><span class="muted">Slowest page request</span><b>${ms(slowest?.slowest_ms)}</b><span class="muted">${escape(slowest?.what)}</span></div>
  <div class="tile"><span class="muted">Full report download</span><b>${ms(download?.slowest_ms)}</b><span class="muted">${download ? `${requests(download.requests)}, ${number(download.rows)} orders` : ""}</span></div>
  <div class="tile"><span class="muted">Requests rated</span><b>${counts.good} good</b><span class="muted">${counts.watch} watch · ${counts.slow} slow${counts.skipped ? ` · ${counts.skipped} skipped` : ""}</span></div>
</div>
<p class="verdict">${escape(verdict)}</p>

<h2>Timings</h2>
<table>
  <tr><th>Request</th><th class="n">Fastest</th><th class="n">Slowest</th><th class="n">Rows</th><th>Rating</th></tr>
  ${timings
    .map((t) => {
      const r = rating(t);
      const rows = t.requests ? `${number(t.rows)} in ${requests(t.requests)}` : number(t.rows);
      return `<tr><td>${escape(t.what)}${t.note ? `<div class="muted">${escape(t.note)}</div>` : ""}</td><td class="n">${ms(t.fastest_ms)}</td><td class="n">${ms(t.slowest_ms)}</td><td class="n">${rows}</td><td><span class="pill ${r}">${LABEL[r]}</span></td></tr>`;
    })
    .join("\n  ")}
</table>
<p class="muted">Good: under 100 ms (the report download: under 1 second). Watch: up to 200 ms (3 seconds). Slow: more. Each request ran 3 times, as a signed-in admin, so the access rules applied. These are the database's times only: the network and the browser typically add 50 to 200 ms per request.</p>

<h2>What's slow, and how to fix it</h2>
${(run.findings ?? []).length ? run.findings.map((f) => `<div class="finding"><b>${escape(f.what)}</b><div><span class="muted">Cause:</span> ${escape(f.cause)}</div><div><span class="muted">Fix:</span> ${escape(f.fix)}</div></div>`).join("\n") : "<p>Nothing needs fixing at this size.</p>"}

${(run.notes ?? []).length ? `<h2>Notes</h2><ul>${run.notes.map((n) => `<li>${escape(n)}</li>`).join("")}</ul>` : ""}

<section class="keep">
<h2>TEST put back as it was</h2>
<p>${restored ? "Every sample order, line, note, history entry, factory and organization was removed: TEST's counts match those before the run." : "<b>TEST's counts after cleanup don't all match those before the run; see the rows that differ.</b>"}</p>
<table>
  <tr><th>Table</th><th class="n">Before</th><th class="n">After cleanup</th></tr>
  ${tables.map((k) => `<tr><td>${escape(k)}</td><td class="n">${number(run.before?.[k])}</td><td class="n">${number(run.after?.[k])}${run.before?.[k] === run.after?.[k] ? "" : ' <span class="pill slow">Differs</span>'}</td></tr>`).join("\n  ")}
</table>
</section>

<footer>Run from ${escape(when(run.started))} to ${escape(when(run.finished))}. Made by /run-load-test (supabase/tests/load_test).</footer>
</body></html>`;

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");
const folder = join(root, "load-test-reports");
mkdirSync(folder, { recursive: true });
const stamp = new Date(run.started ?? Date.now()).toISOString().slice(0, 16).replace(/[:T]/g, "-");
const name = `load-test-${stamp}-${run.orders ?? "x"}-orders`;
const page = join(folder, `${name}.html`);
const pdf = join(folder, `${name}.pdf`);
writeFileSync(page, html);
execFileSync(browser, ["--headless", "--disable-gpu", "--no-pdf-header-footer", `--print-to-pdf=${pdf}`, `file:///${page.replace(/\\/g, "/")}`], { stdio: "ignore" });
rmSync(page);
if (!existsSync(pdf)) {
  console.error("The browser didn't write the PDF.");
  process.exit(1);
}
console.log(pdf);
