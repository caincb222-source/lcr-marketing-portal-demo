import "server-only";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { HEADERS, TABS, SERVICE_SEED, serviceSeedToRow } from "@/lib/schema";

/**
 * Dev-only stand-in for the Google Sheet.
 *
 * Turn on with LCR_FIXTURES=1 in .env.local. It swaps what readTab/appendRow
 * return — nothing downstream knows the difference, so the gallery, typeaheads,
 * validation, submit and status pages all exercise their real code paths. This
 * exists so the portal can be reviewed and demoed before the Google Cloud
 * service account is provisioned.
 *
 * Hard-disabled in production: see isFixtureMode() below. If this ever runs on
 * the real deployment, agents would get flyers of houses that aren't for sale.
 */

export function isFixtureMode(): boolean {
  if (isDemoMode()) return true;
  return (
    process.env.LCR_FIXTURES === "1" && process.env.NODE_ENV !== "production"
  );
}

/**
 * Public portfolio demo. Unlike LCR_FIXTURES this is allowed in production,
 * because the demo deployment has no Google Sheet, no mail key and no Blob
 * store behind it: every row it shows is invented, and nothing leaves the
 * server. Visitors are signed in as the made-up agent below.
 */
export function isDemoMode(): boolean {
  return process.env.LCR_DEMO === "1";
}

export const DEMO_EMAIL = "demo.agent@example.com";

/** Invented rows shaped like the real exports, enough to exercise search and validation. */
const AGENT_ROWS: string[][] = [
  ["Demo Agent", "demo.agent@example.com", "+1(555) 010-0100", "", "Demo"],
  ["Jordan Reyes", "jordan.reyes@example.com", "+1(555) 010-0142", "", ""],
  ["Casey Morgan", "casey.morgan@example.com", "+1(555) 010-0177", "", ""],
  ["Taylor Brooks", "taylor.brooks@example.com", "+1(555) 010-0188", "", ""],
];

const LISTING_ROWS: string[][] = [
  [
    "90000101", "Active", "123 Sample Oak Dr", "Tyler", "TX", "75703",
    "249000", "Single Family Residence", "3", "2", "1376", "Demo Agent",
    "5", "2026-11-08", "",
  ],
  [
    "90000102", "Active", "456 Example Ridge Rd", "Lindale", "TX", "75771",
    "299900", "Single Family Residence", "3", "2", "1618", "Jordan Reyes",
    "5", "2026-11-07", "",
  ],
  [
    "90000103", "Active", "789 Placeholder Ln", "Hideaway", "TX", "75771",
    "415000", "Single Family Residence", "4", "3", "2410", "Casey Morgan",
    "12", "2026-10-30", "",
  ],
  [
    "90000104", "Active", "1010 Mockingbird Test Ct", "Whitehouse", "TX", "75791",
    "339000", "Single Family Residence", "4", "2", "1990", "Demo Agent",
    "9", "2026-10-21", "",
  ],
];

const SOLD_ROWS: string[][] = [
  [
    "90000201", "Sold", "222 Demo Creek Rd", "Tyler", "TX", "75706",
    "480000", "480000", "2026-11-01", "Single Family Residence", "3", "3",
    "2600", "Demo Agent", "OUTSIDE AGENT", "OUTSIDE OFFICE", "", "",
  ],
  [
    "90000202", "Sold", "333 Sample Pine Way", "Lindale", "TX", "75771",
    "190000", "190000", "2026-10-15", "Single Family Residence", "2", "1",
    "1128", "Taylor Brooks", "Example Buyer Agent", "Example Realty", "", "",
  ],
];

/**
 * Submissions land in a temp file so the confirmation and status pages work in
 * preview. A module-level array would not survive: in dev the route handler and
 * the status page are compiled into separate module graphs and would each get
 * their own copy. Against a real Sheet both sides hit the same spreadsheet, so
 * this file only exists for fixture mode.
 */
const REQUEST_STORE = path.join(os.tmpdir(), "lcr-portal-fixture-requests.json");

function readSubmitted(): string[][] {
  try {
    const parsed = JSON.parse(fs.readFileSync(REQUEST_STORE, "utf8"));
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function fixtureTab(tab: string): string[][] {
  const header = HEADERS[tab] ?? [];

  if (tab === TABS.services) {
    return [header, ...SERVICE_SEED.map(serviceSeedToRow)];
  }
  if (tab === TABS.agents) return [header, ...AGENT_ROWS];
  if (tab === TABS.listings) return [header, ...LISTING_ROWS];
  if (tab === TABS.soldListings) return [header, ...SOLD_ROWS];
  if (tab === TABS.requests) return [header, ...readSubmitted()];

  return [header];
}

export function fixtureAppend(tab: string, row: string[]): void {
  if (tab !== TABS.requests) return;
  const rows = readSubmitted();
  rows.push(row);
  fs.writeFileSync(REQUEST_STORE, JSON.stringify(rows), "utf8");
}
