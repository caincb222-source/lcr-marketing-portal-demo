import "server-only";
import {
  columnLetter,
  ensureGrid,
  ensureTab,
  readTab,
  writeRange,
} from "@/lib/sheets";
import { HEADERS, TABS } from "@/lib/schema";
import { getTabHeaders } from "@/lib/data";

/**
* Snapshot replace for the three data tabs the listing sweeper owns.
*
* The sweeper keeps the authoritative CSVs in Bob's LCR MARKETING folder and
* pushes the result here, so nothing needs a Google credential on his machine
* and the portal stays the only holder of the service-account key.
*
* These tabs are snapshots, not append-only logs: each sync rewrites the data
* rows and blanks whatever the previous, longer snapshot left behind. The
* header row is never touched, and Requests/Services are never written here.
*
* Sold listings are deliberately trimmed to a recent window (see
* `trimBySoldAge`). The full sold history lives in the CSV; the sheet only
* needs what an agent might still plausibly order a "just sold" piece for.
*/

export type SyncableTab = "listings" | "sold_listings" | "agents" | "briefs";

export const SYNCABLE: Record<SyncableTab, string> = {
  listings: TABS.listings,
  sold_listings: TABS.soldListings,
  agents: TABS.agents,
  briefs: TABS.briefs,
};

export type SyncResult = {
  tab: string;
  written: number;
  cleared: number;
  dropped_as_stale?: number;
};

/** Align loose objects to the tab's header order; unknown keys are ignored. */
function toRows(
  records: Record<string, unknown>[],
  headers: readonly string[],
  ): string[][] {
  /* Stamped here rather than trusted from the payload. The sweeper runs on
     Bob's machine, so a clock skew or a hand-edited CSV could otherwise
     backdate a row and make a stale listing look fresh to /l/[mls]. */
  const syncedAt = new Date().toISOString();

  return records.map((record) =>
    headers.map((key) => {
      if (key === "synced_at") return syncedAt;
      const value = record[key];
      return value === null || value === undefined ? "" : String(value).trim();
    }),
                     );
}

/**
* Keep only sold rows inside the window. A row whose sold_date is missing or
* unparseable is KEPT on purpose -- dropping records we failed to understand
* is the more damaging mistake.
*/
export function trimBySoldAge(
  records: Record<string, unknown>[],
  maxAgeDays: number,
  ): { kept: Record<string, unknown>[]; dropped: number } {
  if (!Number.isFinite(maxAgeDays) || maxAgeDays <= 0) {
    return { kept: records, dropped: 0 };
  }

const cutoff = Date.now() - maxAgeDays * 24 * 60 * 60 * 1000;
  const kept = records.filter((record) => {
    const raw = String(record.sold_date ?? "").trim();
    if (!raw) return true;
    const sold = Date.parse(raw);
    if (Number.isNaN(sold)) return true;
    return sold >= cutoff;
  });

return { kept, dropped: records.length - kept.length };
}

/**
* Rewrite a tab's data rows.
*
* Note: this uses values.update, which will not grow a tab's grid. Our tabs
* are provisioned well above their real row counts, so a sync that suddenly
* exceeded the grid would fail loudly rather than silently truncate -- which
* is the behaviour we want.
*/
export async function replaceTab(
  tab: string,
  headers: readonly string[],
  rows: string[][],
  ): Promise<SyncResult> {
  const existing = await readTab(tab);
  const previousDataRows = Math.max(existing.length - 1, 0);
  const last = columnLetter(headers.length);

if (rows.length > 0) {
  await writeRange(`${tab}!A2:${last}${rows.length + 1}`, rows);
}

const leftover = previousDataRows - rows.length;
  if (leftover > 0) {
    const start = rows.length + 2;
    const blank = Array.from({ length: leftover }, () =>
      Array.from({ length: headers.length }, () => ""),
                             );
    await writeRange(`${tab}!A${start}:${last}${start + leftover - 1}`, blank);
  }

return { tab, written: rows.length, cleared: Math.max(leftover, 0) };
}

/**
 * Replace one syncable tab from loose records.
 *
 * Returns a list because one supplied key can own more than one tab: sold
 * listings are written twice, trimmed into SoldListings and whole into
 * SoldArchive. The sweeper still sends one payload and knows nothing about
 * the split -- which tab needs which window is this server's judgement, not
 * the sweeper's.
 */
export async function syncTab(
  which: SyncableTab,
  records: Record<string, unknown>[],
  soldMaxAgeDays?: number,
): Promise<SyncResult[]> {
  const tab = SYNCABLE[which];
  /* Provisioned on the way in rather than by hand. The Briefs and SoldArchive
     tabs shipped after the sheet was first built, and a positional read
     against a tab somebody typed the headers into themselves is a
     silent-corruption risk. */
  await ensureTab(tab, HEADERS[tab] ?? []);
  /* values.update refuses to write outside the grid, so the grid has to fit
     first. Both halves of this have already bitten: appending lcr_side took
     SoldListings to 27 columns, and the archive is past the 1000-row default
     a new sheet is born with. */
  await ensureGrid(tab, records.length + 1, (HEADERS[tab] ?? []).length);

  // Reconciled against the live sheet rather than assumed: tabs created before
  // the sweeper gained photo/remarks columns get them appended here, and the
  // rows are aligned to the sheet's real order.
  const headers = await getTabHeaders(tab);

  if (which !== "sold_listings") {
    return [await replaceTab(tab, headers, toRows(records, headers))];
  }

  const { kept, dropped } = trimBySoldAge(records, soldMaxAgeDays ?? 0);
  const trimmed = await replaceTab(tab, headers, toRows(kept, headers));

  /* The archive is the same payload with no window applied. The market maths
     behind a brief looks back two years; SoldListings deliberately does not
     reach that far, and widening it would also widen what an agent can order
     a "just sold" piece for. */
  const archiveTab = TABS.soldArchive;
  await ensureTab(archiveTab, HEADERS[archiveTab] ?? []);
  await ensureGrid(archiveTab, records.length + 1, (HEADERS[archiveTab] ?? []).length);
  const archiveHeaders = await getTabHeaders(archiveTab);
  const archived = await replaceTab(
    archiveTab,
    archiveHeaders,
    toRows(records, archiveHeaders),
  );

  return [{ ...trimmed, dropped_as_stale: dropped }, archived];
}
