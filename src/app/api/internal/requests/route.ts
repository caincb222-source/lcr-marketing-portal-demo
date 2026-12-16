import { NextResponse } from "next/server";
import { checkWorkerAuth } from "@/lib/worker-auth";
import { listAndClaimPendingRequests } from "@/lib/worker";
import { attachListingMedia } from "@/lib/listing-media";
import { SheetNotConfiguredError } from "@/lib/sheets";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
* GET /api/internal/requests
*
* Called by the fulfillment worker instead of reading the Google Sheet
* directly. Returns every currently-fulfillable request, fully hydrated with
* listing/agent data plus the listing's photos and MLS remarks, and marks
* each one "processing" so a second concurrent poll won't pick it up too.
* Requests that fail a deterministic check (bad service, missing listing) are
* auto-marked "failed" and reported separately rather than returned as work.
*/
export async function GET(request: Request) {
    if (!checkWorkerAuth(request)) {
        return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

try {
    const result = await listAndClaimPendingRequests();
    // Photos and remarks are read off the live listing page, so trouble there
    // is reported per-request rather than sinking the whole poll.
    const ready = await attachListingMedia(result.ready);
    return NextResponse.json({ ...result, ready });
} catch (caught) {
    if (caught instanceof SheetNotConfiguredError) {
        return NextResponse.json({ error: caught.message }, { status: 503 });
    }
    console.error("Worker pending-requests fetch failed:", caught);
    return NextResponse.json(
        { error: "Failed to read requests." },
        { status: 500 },
        );
}
}
