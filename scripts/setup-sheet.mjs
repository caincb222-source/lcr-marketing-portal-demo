#!/usr/bin/env node
/**
 * One-time provisioning for the "LCR Marketing Portal" Google Sheet.
 *
 * Assumes Bob has already created an empty spreadsheet in HIS Google Drive and
 * shared it with the service account as an Editor. (We deliberately do NOT
 * create the spreadsheet from here — a file created by a service account is
 * owned by the service account and never shows up in Bob's Drive.)
 *
 * What it does, idempotently:
 *   1. Adds any missing tab: Services, Listings, SoldListings, Agents, Requests
 *   2. Writes the header row for each tab
 *   3. Freezes + bolds the header row
 *   4. Seeds the Services tab (only rows whose service_id is not already there)
 *
 * Safe to re-run. It never deletes data rows.
 *
 * Usage:  npm run sheet:setup
 */
import {
  loadEnv,
  requireEnv,
  getTabs,
  batchUpdate,
  writeRange,
  readRange,
  columnLetter,
  ensureGridSize,
} from "./lib/sheets-node.mjs";
import {
  TABS,
  HEADERS,
  SERVICE_SEED,
  serviceSeedToRow,
} from "../src/lib/sheet-schema.mjs";

loadEnv();
requireEnv([
  "GOOGLE_SERVICE_ACCOUNT_EMAIL",
  "GOOGLE_PRIVATE_KEY",
  "GOOGLE_SHEET_ID",
]);

const TAB_NAMES = Object.values(TABS);

async function main() {
  console.log("\nLCR Marketing Portal — sheet setup\n");

  let tabs = await getTabs();
  console.log(`Connected. Existing tabs: ${[...tabs.keys()].join(", ") || "(none)"}`);

  // 1. Create missing tabs.
  const toCreate = TAB_NAMES.filter((name) => !tabs.has(name));
  if (toCreate.length > 0) {
    console.log(`\nCreating tabs: ${toCreate.join(", ")}`);
    await batchUpdate(
      toCreate.map((title) => ({ addSheet: { properties: { title } } })),
    );
    tabs = await getTabs();
  } else {
    console.log("\nAll tabs already exist.");
  }

  // Google's default "Sheet1" is left over from creating the spreadsheet.
  // Remove it, but only if it's genuinely empty — never destroy typed data.
  if (tabs.has("Sheet1") && !TAB_NAMES.includes("Sheet1")) {
    const leftovers = await readRange("Sheet1!A1:Z10");
    if (leftovers.length === 0) {
      await batchUpdate([
        { deleteSheet: { sheetId: tabs.get("Sheet1").sheetId } },
      ]);
      tabs.delete("Sheet1");
      console.log("Removed the empty default Sheet1 tab.");
    } else {
      console.log("Left Sheet1 alone — it has something in it.");
    }
  }

  // 2 + 3. Headers, frozen and bold.
  const formatting = [];
  for (const tab of TAB_NAMES) {
    const headers = HEADERS[tab];
    const lastColumn = columnLetter(headers.length);

    // A fresh tab is 26 columns wide; widen it before writing a wider header.
    const info = await ensureGridSize(tab, tabs.get(tab), 1000, headers.length);
    tabs.set(tab, info);

    await writeRange(`${tab}!A1:${lastColumn}1`, [headers]);
    console.log(`  ${tab}: ${headers.length} columns`);

    const { sheetId } = info;
    formatting.push(
      {
        updateSheetProperties: {
          properties: { sheetId, gridProperties: { frozenRowCount: 1 } },
          fields: "gridProperties.frozenRowCount",
        },
      },
      {
        repeatCell: {
          range: { sheetId, startRowIndex: 0, endRowIndex: 1 },
          cell: {
            userEnteredFormat: {
              textFormat: { bold: true },
              backgroundColor: { red: 0.08, green: 0.08, blue: 0.08 },
              // White on near-black — matches the site header. Never gold.
              horizontalAlignment: "LEFT",
            },
          },
          fields:
            "userEnteredFormat(textFormat,backgroundColor,horizontalAlignment)",
        },
      },
      {
        repeatCell: {
          range: { sheetId, startRowIndex: 0, endRowIndex: 1 },
          cell: {
            userEnteredFormat: {
              textFormat: {
                bold: true,
                foregroundColor: { red: 1, green: 1, blue: 1 },
              },
            },
          },
          fields: "userEnteredFormat.textFormat",
        },
      },
    );
  }
  await batchUpdate(formatting);
  console.log("\nHeaders written and frozen.");

  // 4. Seed Services, skipping any service_id already present.
  const existingServiceRows = await readRange(`${TABS.services}!A2:A`);
  const existingIds = new Set(
    existingServiceRows.map((row) => (row[0] ?? "").trim()).filter(Boolean),
  );

  const newSeeds = SERVICE_SEED.filter(
    (seed) => !existingIds.has(seed.service_id),
  );

  if (newSeeds.length === 0) {
    console.log("Services tab already seeded — nothing to add.");
  } else {
    const startRow = existingServiceRows.length + 2;
    const lastColumn = columnLetter(HEADERS[TABS.services].length);
    await writeRange(
      `${TABS.services}!A${startRow}:${lastColumn}${startRow + newSeeds.length - 1}`,
      newSeeds.map(serviceSeedToRow),
    );
    console.log(
      `Seeded ${newSeeds.length} service(s): ${newSeeds
        .map((seed) => `${seed.service_id} (${seed.status})`)
        .join(", ")}`,
    );
  }

  console.log(
    `\nDone.\n\nNext: run \`npm run sheet:migrate\` to load the listing and agent CSVs.\n` +
      `Sheet: https://docs.google.com/spreadsheets/d/${process.env.GOOGLE_SHEET_ID}\n`,
  );
}

main().catch((error) => {
  console.error(`\nSetup failed:\n${error.message}\n`);
  process.exit(1);
});
