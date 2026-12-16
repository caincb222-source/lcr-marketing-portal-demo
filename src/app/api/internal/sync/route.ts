import { NextResponse } from "next/server";
import { checkWorkerAuth } from "@/lib/worker-auth";
import { SYNCABLE, syncTab, type SyncResult, type SyncableTab } from "@/lib/sync";
import { SheetNotConfiguredError } from "@/lib/sheets";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
* POST /api/internal/sync
*
* How the listing sweeper pushes fresh data into the portal's sheet without
* anyone needing a Google credential outside Vercel.
*
* Body (every tab optional -- only what you send gets rewritten):
* {
* "listings": [ { mls_id, address, ... }, ... ],
* "sold_listings": [ { mls_id, sold_date, ... }, ... ],
* "agents": [ { agent_name, email, ... }, ... ],
*   "briefs": [ { brief_id, town, band, ... }, ... ],
* "sold_max_age_days": 20
* }
*
* Each supplied tab is REPLACED, not appended -- send the whole current set.
* Sending an empty array would therefore wipe a tab, so that is rejected;
* pass the key only when you mean to rewrite it.
*/

type Body = {
  listings?: unknown;
  sold_listings?: unknown;
  agents?: unknown;
  briefs?: unknown;
  sold_max_age_days?: unknown;
};

function isRecordArray(value: unknown): value is Record<string, unknown>[] {
  return (
    Array.isArray(value) &&
    value.every(
      (entry) =>
        typeof entry === "object" && entry !== null && !Array.isArray(entry),
      )
    );
}

export async function POST(request: Request) {
  if (!checkWorkerAuth(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

let body: Body;
  try {
    body = (await request.json()) as Body;
  } catch {
    return NextResponse.json({ error: "Body must be JSON." }, { status: 400 });
  }

const soldMaxAgeDays =
  typeof body.sold_max_age_days === "number" ? body.sold_max_age_days : 20;

const requested: SyncableTab[] = (
  Object.keys(SYNCABLE) as SyncableTab[]
  ).filter((key) => body[key] !== undefined);

if (requested.length === 0) {
  return NextResponse.json(
    { error: "Send at least one of: listings, sold_listings, agents, briefs." },
    { status: 400 },
    );
}

for (const key of requested) {
  const value = body[key];
  if (!isRecordArray(value)) {
    return NextResponse.json(
      { error: `"${key}" must be an array of objects.` },
      { status: 400 },
      );
  }
  // A snapshot replace with nothing in it empties the tab. Almost always a
  // bug upstream rather than an intention, so make the caller be explicit.
  if (value.length === 0) {
    return NextResponse.json(
      { error: `"${key}" was empty -- refusing to blank the tab.` },
      { status: 400 },
      );
  }
}

try {
  const results: SyncResult[] = [];
  for (const key of requested) {
    /* Spread: one key can own more than one tab. sold_listings writes both
       SoldListings (trimmed) and SoldArchive (whole), and the caller should
       see both results rather than a nested array. */
    results.push(
      ...(await syncTab(
        key,
        body[key] as Record<string, unknown>[],
        soldMaxAgeDays,
      )),
    );
  }
  return NextResponse.json({ ok: true, results });
} catch (caught) {
  if (caught instanceof SheetNotConfiguredError) {
    return NextResponse.json({ error: caught.message }, { status: 503 });
  }
  console.error("Sheet sync failed:", caught);
  return NextResponse.json({ error: "Sync failed." }, { status: 500 });
}
}
