#!/usr/bin/env node
/**
 * QA helper: write a listing's photos + MLS remarks into the sheet's
 * hero_photo / photo_2 / photo_3 / description columns.
 *
 * In production the sweeper owns this job. This script exists so the
 * fulfillment engine can be tested end to end without it.
 *
 * Lofty puts these pages behind Cloudflare — a plain server-side fetch gets an
 * HTTP 218 JS-retry stub with no JSON-LD, from any machine. So the supported
 * path is to capture the payload in a real browser and hand it over:
 *
 *   1. Open the listing page in a browser.
 *   2. Take the JSON-LD block with the LONGEST image array, upgrade the
 *      thumbnails (drop the `w<N>_` prefix, swap `-jpg.webp` for `.jpg`).
 *   3. Save {mls_id, hero_photo, photo_2, photo_3, description} to a file.
 *
 * Usage:
 *   node scripts/seed-listing-photos.mjs <mls_id> --json payload.json [--sold]
 *   node scripts/seed-listing-photos.mjs <mls_id> --clear [--sold]
 */
import fs from "node:fs";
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
const tab = args.includes("--sold") ? TABS.soldListings : TABS.listings;
const clearing = args.includes("--clear");
const jsonFlag = args.indexOf("--json");
const mlsId = args.find((a) => !a.startsWith("--") && a !== args[jsonFlag + 1]);

if (!mlsId || (!clearing && jsonFlag === -1)) {
  console.error(
    "Usage: node scripts/seed-listing-photos.mjs <mls_id> --json <file> [--sold]",
  );
  process.exit(1);
}

const PHOTO_COLUMNS = ["hero_photo", "photo_2", "photo_3", "description"];

const updates = clearing
  ? Object.fromEntries(PHOTO_COLUMNS.map((c) => [c, ""]))
  : JSON.parse(fs.readFileSync(args[jsonFlag + 1], "utf8"));

const rows = await readRange(tab);
const header = (rows[0] ?? []).map((c) => String(c).trim());
const canonical = HEADERS[tab];

// Append any canonical column the sheet is missing — same by-name rule the app
// uses. Existing headers are never reordered or overwritten.
const missing = canonical.filter((c) => !header.includes(c));
const finalHeader = missing.length ? [...header, ...missing] : header;
if (missing.length) {
  await writeRange(`${tab}!A1:${columnLetter(finalHeader.length)}1`, [finalHeader]);
  console.log(`added column(s) to ${tab}: ${missing.join(", ")}`);
}

const idIndex = finalHeader.indexOf("mls_id");
const rowIndex = rows.findIndex(
  (row, i) => i > 0 && String(row[idIndex] ?? "").trim() === mlsId,
);
if (rowIndex < 1) {
  console.error(`No row with mls_id ${mlsId} in ${tab}`);
  process.exit(1);
}

const row = rows[rowIndex];
const address = String(row[finalHeader.indexOf("address")] ?? "").trim();

const padded = [...row].map((cell) => String(cell ?? ""));
while (padded.length < finalHeader.length) padded.push("");

for (const column of PHOTO_COLUMNS) {
  const at = finalHeader.indexOf(column);
  if (at === -1) continue;
  if (clearing) {
    padded[at] = "";
  } else if (updates[column]) {
    padded[at] = String(updates[column]);
  }
}

const sheetRow = rowIndex + 1;
await writeRange(
  `${tab}!A${sheetRow}:${columnLetter(finalHeader.length)}${sheetRow}`,
  [padded],
);

console.log(`\n${mlsId} — ${address}  (${tab} row ${sheetRow})`);
for (const column of PHOTO_COLUMNS) {
  const at = finalHeader.indexOf(column);
  const value = at === -1 ? "" : padded[at];
  console.log(
    `  ${column.padEnd(12)} ${value ? String(value).slice(0, 88) : "(cleared)"}`,
  );
}
