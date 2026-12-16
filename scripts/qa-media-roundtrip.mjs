#!/usr/bin/env node
/**
 * End-to-end QA for the media path, against a deployed environment.
 *
 * Proves the whole chain the sweeper will use once img.chime.me is known to
 * block Vercel:
 *
 *   local photo bytes -> POST /api/internal/media -> Blob URL
 *   -> written into hero_photo/photo_2/photo_3
 *   -> POST /api/internal/fulfill renders and emails the review proof
 *
 * Reads Google credentials from .env.local. Everything else comes from flags
 * or env so no deployment secret is ever written to disk.
 *
 * Usage:
 *   node scripts/qa-media-roundtrip.mjs \
 *     --base https://<deployment> \
 *     --token <INTERNAL_WORKER_TOKEN> \
 *     [--bypass <VERCEL_AUTOMATION_BYPASS_SECRET>] \
 *     [--mls 26011601] [--photos <dir>] [--no-fulfill]
 */
import fs from "node:fs";
import path from "node:path";
import {
  loadEnv,
  requireEnv,
  readRange,
  writeRange,
  columnLetter,
} from "./lib/sheets-node.mjs";
import { TABS, HEADERS } from "../src/lib/sheet-schema.mjs";

loadEnv();
requireEnv([
  "GOOGLE_SERVICE_ACCOUNT_EMAIL",
  "GOOGLE_PRIVATE_KEY",
  "GOOGLE_SHEET_ID",
]);

const args = process.argv.slice(2);
const flag = (name, fallback = "") => {
  const at = args.indexOf(`--${name}`);
  return at === -1 ? fallback : args[at + 1];
};

const base = (flag("base", process.env.QA_BASE_URL ?? "")).replace(/\/+$/, "");
const token = flag("token", process.env.INTERNAL_WORKER_TOKEN ?? "");
const bypass = flag("bypass", process.env.VERCEL_AUTOMATION_BYPASS_SECRET ?? "");
const mlsId = flag("mls", "26011601");
const photoDir = flag("photos", path.join(process.cwd(), "qa-photos"));
const skipFulfill = args.includes("--no-fulfill");

if (!base || !token) {
  console.error("Need --base <url> and --token <INTERNAL_WORKER_TOKEN>.");
  process.exit(1);
}

/** Vercel preview deployments sit behind SSO unless a bypass is supplied. */
function headers(extra = {}) {
  return {
    Authorization: `Bearer ${token}`,
    ...(bypass ? { "x-vercel-protection-bypass": bypass } : {}),
    ...extra,
  };
}

async function guardProtection() {
  const probe = await fetch(`${base}/api/internal/media`, {
    headers: headers(),
    redirect: "manual",
  });
  if (probe.status === 302 || probe.status === 307) {
    const location = probe.headers.get("location") ?? "";
    if (location.includes("vercel.com/sso")) {
      console.error(
        "\nThis deployment is behind Vercel Deployment Protection.\n" +
          "Pass --bypass <secret> (Settings -> Deployment Protection ->\n" +
          "Protection Bypass for Automation), or disable protection.\n",
      );
      process.exit(1);
    }
  }
  return probe;
}

console.log(`\nbase   : ${base}`);
console.log(`listing: ${mlsId}\n`);

const probe = await guardProtection();
if (probe.ok) {
  const body = await probe.json().catch(() => ({}));
  console.log("reachability probe from the deployment:");
  console.log(`  chime_fetchable : ${body.chime_fetchable}`);
  console.log(`  blob_configured : ${body.blob_configured}`);
  console.log(`  region          : ${body.region}`);
  for (const r of body.results ?? []) {
    console.log(
      `    ${r.ok ? "OK     " : "BLOCKED"} ${String(r.status).padStart(3)} ${String(r.bytes ?? 0).padStart(8)}b  ${new URL(r.url).hostname}`,
    );
  }
} else {
  console.log(`reachability probe: HTTP ${probe.status}`);
}

/* ---------- 1. upload the photo bytes ---------- */

const slots = ["hero_photo", "photo_2", "photo_3"];
const files = ["p1.jpg", "p2.jpg", "p3.jpg"].map((f) => path.join(photoDir, f));

for (const file of files) {
  if (!fs.existsSync(file)) {
    console.error(`\nMissing ${file}. Point --photos at the download folder.`);
    process.exit(1);
  }
}

console.log("\nuploading photo bytes to /api/internal/media:");
const uploaded = [];
for (let i = 0; i < files.length; i++) {
  const bytes = fs.readFileSync(files[i]);
  const key = `${mlsId}-${slots[i]}`;
  const response = await fetch(
    `${base}/api/internal/media?key=${encodeURIComponent(key)}`,
    {
      method: "POST",
      headers: headers({ "Content-Type": "image/jpeg" }),
      body: bytes,
    },
  );
  const body = await response.json().catch(() => ({}));
  if (!response.ok || !body.url) {
    console.error(`  ${slots[i]}: HTTP ${response.status} ${JSON.stringify(body)}`);
    process.exit(1);
  }
  console.log(`  ${slots[i].padEnd(11)} ${bytes.length} bytes -> ${body.url.slice(0, 78)}`);
  uploaded.push(body.url);
}

/* ---------- 2. write the Blob URLs into the sheet ---------- */

const rows = await readRange(TABS.listings);
const header = (rows[0] ?? []).map((c) => String(c).trim());
const canonical = HEADERS[TABS.listings];
const missing = canonical.filter((c) => !header.includes(c));
const finalHeader = missing.length ? [...header, ...missing] : header;
if (missing.length) {
  await writeRange(
    `${TABS.listings}!A1:${columnLetter(finalHeader.length)}1`,
    [finalHeader],
  );
}

const idIndex = finalHeader.indexOf("mls_id");
const rowIndex = rows.findIndex(
  (row, i) => i > 0 && String(row[idIndex] ?? "").trim() === mlsId,
);
if (rowIndex < 1) {
  console.error(`\nNo row with mls_id ${mlsId}`);
  process.exit(1);
}

const padded = [...rows[rowIndex]].map((c) => String(c ?? ""));
while (padded.length < finalHeader.length) padded.push("");
slots.forEach((slot, i) => {
  const at = finalHeader.indexOf(slot);
  if (at !== -1) padded[at] = uploaded[i];
});

const sheetRow = rowIndex + 1;
await writeRange(
  `${TABS.listings}!A${sheetRow}:${columnLetter(finalHeader.length)}${sheetRow}`,
  [padded],
);
console.log(`\nwrote 3 Blob URLs into Listings row ${sheetRow}`);

/* ---------- 3. run the fulfillment pass ---------- */

if (skipFulfill) {
  console.log("\n--no-fulfill set; stopping here.");
  process.exit(0);
}

console.log("\ntriggering /api/internal/fulfill:");
const run = await fetch(`${base}/api/internal/fulfill`, {
  method: "POST",
  headers: headers(),
});
const result = await run.json().catch(() => ({}));
console.log(`  HTTP ${run.status}  ${result.ms ?? "?"}ms  blob=${result.blob_configured}`);
for (const r of result.rendered ?? []) {
  console.log(
    `  RENDERED ${r.request_id} ${r.service}/${r.variant} ${r.bytes}b in ${r.ms}ms  emailed=${r.review_emailed}`,
  );
  console.log(`           ${r.flyer_url}`);
}
for (const r of result.failed ?? []) console.log(`  FAILED   ${JSON.stringify(r)}`);
for (const r of result.needs_manual_handling ?? []) {
  console.log(`  HELD     ${r.request_id}: ${r.reason}`);
}
console.log("");
