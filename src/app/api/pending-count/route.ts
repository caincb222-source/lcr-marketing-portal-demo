import { NextResponse } from "next/server";
import { readTab, SheetNotConfiguredError } from "@/lib/sheets";
import { TABS } from "@/lib/schema";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * GET /api/pending-count — deliberately public, deliberately uninteresting.
 *
 * The scheduled checker that pings Bob when work is waiting runs in a
 * container with no device bridge and no safe place to keep a secret, so
 * every attempt to give it a bearer token has failed. This endpoint sidesteps
 * that by having nothing worth protecting: it returns a count and an age, and
 * never a name, address, email, or reference number. An anonymous caller
 * learns only how busy the marketing desk is, which is not a secret.
 *
 *   { "pending": 2, "oldest_minutes": 47, "checked_at": "..." }
 *
 * When the sheet can't be read it answers 503 with `pending: null` rather
 * than zero. Nothing waiting and can't tell are different facts, and a
 * checker that confuses them would report a quiet morning during an outage.
 */

const PENDING = "pending";

export async function GET() {
    const noStore = { "Cache-Control": "no-store, max-age=0" };

  try {
        const rows = await readTab(TABS.requests);
        if (rows.length === 0) {
                return NextResponse.json(
                  { pending: 0, oldest_minutes: null, checked_at: new Date().toISOString() },
                  { headers: noStore },
                        );
        }

      const header = rows[0].map((cell) => String(cell ?? "").trim());
        const statusAt = header.indexOf("status");
        const submittedAt = header.indexOf("submitted_at");

      if (statusAt === -1) {
              console.error("Pending count: Requests tab has no status column.");
              return NextResponse.json(
                { pending: null, error: "Requests tab is missing its status column." },
                { status: 503, headers: noStore },
                      );
      }

      const waiting = rows
          .slice(1)
          .filter((row) => String(row[statusAt] ?? "").trim().toLowerCase() === PENDING);

      let oldest: number | null = null;
        if (submittedAt !== -1) {
                const now = Date.now();
                for (const row of waiting) {
                          const stamp = Date.parse(String(row[submittedAt] ?? "").trim());
                          if (Number.isNaN(stamp)) continue;
                          const minutes = Math.max(0, Math.round((now - stamp) / 60000));
                          if (oldest === null || minutes > oldest) oldest = minutes;
                }
        }

      return NextResponse.json(
        {
                  pending: waiting.length,
                  oldest_minutes: oldest,
                  checked_at: new Date().toISOString(),
        },
        { headers: noStore },
            );
  } catch (caught) {
        if (caught instanceof SheetNotConfiguredError) {
                return NextResponse.json(
                  { pending: null, error: caught.message },
                  { status: 503, headers: noStore },
                        );
        }
        console.error("Pending count failed:", caught);
        return NextResponse.json(
          { pending: null, error: "Could not read the request queue." },
          { status: 503, headers: noStore },
              );
  }
}
