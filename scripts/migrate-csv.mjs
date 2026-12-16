#!/usr/bin/env node
/**
 * Load the LCR MARKETING CSVs into the portal's Google Sheet.
 *
 *   listings_active.csv  -> Listings
 *   listings_sold.csv    -> SoldListings
 *   agents_database.csv  -> Agents
 *
 * These are snapshots, not append-only logs, so each run CLEARS the tab's data
 * rows (never the header) and rewrites them. The Requests and Services tabs are
 * never touched.
 *
 * Usage:
 *   npm run sheet:migrate
 *   npm run sheet:migrate -- --dir "C:/path/to/LCR MARKETING"
 *   npm run sheet:migrate -- --dry-run
 */
import fs from "node:fs";
import path from "node:path";
import {
  loadEnv,
  requireEnv,
  getTabs,
  clearRange,
  readRange,
  writeRowsChunked,
  ensureGridSize,
  columnLetter,
  parseCsv,
  alignToHeaders,
} from "./lib/sheets-node.mjs";
import { TABS, HEADERS } from "../src/lib/sheet-schema.mjs";

loadEnv();

const args = process.argv.slice(2);
const dryRun = args.includes("--dry-run");
const dirFlag = args.indexOf("--dir");

const DEFAULT_CSV_DIR = "./data";
const csvDir =
  (dirFlag !== -1 ? args[dirFlag + 1] : undefined) ??
  process.env.LCR_CSV_DIR ??
  DEFAULT_CSV_DIR;

const JOBS = [
  { file: "listings_active.csv", tab: TABS.listings },
  { file: "listings_sold.csv", tab: TABS.soldListings },
  { file: "agents_database.csv", tab: TABS.agents },
];

if (!dryRun) {
  requireEnv([
    "GOOGLE_SERVICE_ACCOUNT_EMAIL",
    "GOOGLE_PRIVATE_KEY",
    "GOOGLE_SHEET_ID",
  ]);
}

async function main() {
  console.log(`\nLCR Marketing Portal — CSV migration`);
  console.log(`Source folder: ${csvDir}`);
  if (dryRun) console.log("DRY RUN — parsing only, nothing will be written.");
  console.log("");

  const missing = JOBS.filter(
    (job) => !fs.existsSync(path.join(csvDir, job.file)),
  );
  if (missing.length > 0) {
    console.error(
      `Could not find: ${missing.map((job) => job.file).join(", ")}\n` +
        `Pass the right folder with --dir "…" or set LCR_CSV_DIR.`,
    );
    process.exit(1);
  }

  const tabs = dryRun
    ? new Map(JOBS.map((job) => [job.tab, { sheetId: 0, rowCount: 0, columnCount: 0 }]))
    : await getTabs();

  for (const job of JOBS) {
    const headers = HEADERS[job.tab];
    const text = fs.readFileSync(path.join(csvDir, job.file), "utf8");
    const parsed = parseCsv(text);
    const { rows, unknown } = alignToHeaders(parsed, headers);

    console.log(`${job.file} -> ${job.tab}`);
    console.log(`  ${rows.length} data rows`);
    if (unknown.length > 0) {
      console.log(
        `  note: no CSV column for ${unknown.join(", ")} — left blank`,
      );
    }

    if (dryRun) {
      console.log(`  sample: ${JSON.stringify(rows[0] ?? [])}\n`);
      continue;
    }

    if (!tabs.has(job.tab)) {
      console.error(
        `  tab "${job.tab}" does not exist — run \`npm run sheet:setup\` first.`,
      );
      process.exit(1);
    }

    // Columns the CSV knows nothing about — the sweeper's hero_photo/photo_2/
    // photo_3/description — must survive a re-migration. Without this, the next
    // CSV refresh would blank every photo the sweeper had fed in, and the
    // fulfillment route would silently stop being able to render.
    const csvColumns = new Set(parsed[0].map((name) => name.trim()));
    const preserved = headers.filter((column) => !csvColumns.has(column));

    if (preserved.length > 0) {
      const existing = await readRange(job.tab);
      const existingHeader = (existing[0] ?? []).map((cell) => String(cell).trim());
      const keyIndex = existingHeader.indexOf(headers[0]);

      if (keyIndex !== -1) {
        const keep = new Map();
        for (const row of existing.slice(1)) {
          const key = String(row[keyIndex] ?? "").trim();
          if (!key) continue;
          const carried = {};
          for (const column of preserved) {
            const at = existingHeader.indexOf(column);
            if (at !== -1) carried[column] = String(row[at] ?? "").trim();
          }
          if (Object.values(carried).some(Boolean)) keep.set(key, carried);
        }

        let restored = 0;
        for (const row of rows) {
          const carried = keep.get(row[0]);
          if (!carried) continue;
          for (const column of preserved) {
            const at = headers.indexOf(column);
            if (at !== -1 && carried[column]) {
              row[at] = carried[column];
              restored += 1;
            }
          }
        }
        console.log(
          `  preserved ${restored} value(s) in ${preserved.join(", ")} across ${keep.size} row(s)`,
        );
      }
    }

    // A fresh tab is only 1000 rows tall and values.update will not grow it,
    // so make room before writing. +1 for the header row.
    await ensureGridSize(
      job.tab,
      tabs.get(job.tab),
      rows.length + 1,
      headers.length,
    );

    // Clear old data rows only; row 1 keeps the header.
    await clearRange(`${job.tab}!A2:${columnLetter(headers.length)}`);
    await writeRowsChunked(job.tab, rows, 2, headers.length);
    console.log(`  done\n`);
  }

  console.log(
    dryRun
      ? "Dry run complete — re-run without --dry-run to write.\n"
      : `Migration complete.\nSheet: https://docs.google.com/spreadsheets/d/${process.env.GOOGLE_SHEET_ID}\n`,
  );
}

main().catch((error) => {
  console.error(`\nMigration failed:\n${error.message}\n`);
  process.exit(1);
});
