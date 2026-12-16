import "server-only";
import { columnLetter, readTab, writeRange } from "@/lib/sheets";
import { HEADERS, TABS } from "@/lib/schema";
import { getServices, findAgent, findListing } from "@/lib/data";
import type { RequestStatus } from "@/lib/types";
import { checkPhotos, describeBlocked } from "@/lib/flyers/photo-hosts";
import { checkPhotoRule } from "@/lib/flyers/photo-rule";
import { findValueLanguage } from "@/lib/compliance";

/**
 * Backend for the /api/internal/requests* routes -- the surface the scheduled
 * fulfillment worker polls instead of touching Google Sheets directly.
 *
 * Reuses the same data.ts/sheets.ts helpers the public site uses, so the -1
 * sentinel handling, price formatting, and agent/listing lookups live in
 * exactly one place instead of being re-implemented in a prompt.
 */

const REQUEST_COLS = HEADERS[TABS.requests];
const COL = Object.fromEntries(
    REQUEST_COLS.map((name, index) => [name, index]),
  ) as Record<string, number>;

const ELIGIBLE_STATUSES = ["", "pending", "new", "submitted", "requested"];

function padRow(row: string[]): string[] {
    const result = row.slice(0, REQUEST_COLS.length);
    while (result.length < REQUEST_COLS.length) result.push("");
    return result;
}

function isEligible(row: string[]): boolean {
    const status = (row[COL.status] ?? "").trim().toLowerCase();
    const outputUrl = (row[COL.output_url] ?? "").trim();
    if (outputUrl) return false;
    return ELIGIBLE_STATUSES.includes(status);
}

/**
 * Hold a request and say so on the row.
 *
 * A held request is otherwise invisible. The reason lives only in this run's
 * response body, so the Desk lists the row under "In flight" with nothing to
 * explain it, and a request can sit for weeks looking like it is on its way.
 * Writing the reason to notes leaves status and output_url untouched, so the
 * row stays eligible and every later run re-evaluates it from scratch -- the
 * only thing that changes is that the desk can now read why it is waiting.
 *
 * The note is rewritten only when the reason changes, so an unfixable hold
 * does not cost a Sheets write every hour.
 */
async function hold(
  sheetRowNumber: number,
  row: string[],
  needsAttention: NeedsAttention[],
  entry: NeedsAttention,
): Promise<void> {
  needsAttention.push(entry);

  const note = `${HELD_PREFIX}${entry.reason}`;
  if ((row[COL.notes] ?? "") === note) return;

  const updated = [...row];
  updated[COL.notes] = note;
  await writeRow(sheetRowNumber, updated);
}

function parseExtraFields(json: string): Record<string, string> {
    if (!json || !json.trim()) return {};
    try {
          const parsed: unknown = JSON.parse(json);
          if (typeof parsed === "object" && parsed !== null) {
                  return parsed as Record<string, string>;
          }
          return {};
    } catch {
          return {};
    }
}

async function writeRow(sheetRowNumber: number, row: string[]): Promise<void> {
    // sheetRowNumber is the 1-based row in the sheet; row 1 is the header.
  // The last column is derived from the schema, never hardcoded: padRow pads
  // to REQUEST_COLS.length, so a literal ":K" would send more values than the
  // range holds the moment a column is added, and Sheets rejects the write.
  const lastColumn = columnLetter(REQUEST_COLS.length);
  await writeRange(
        `${TABS.requests}!A${sheetRowNumber}:${lastColumn}${sheetRowNumber}`,
        [padRow(row)],
      );
}

export type HydratedRequest = {
    request_id: string;
    service_id: string;
    canva_template_id: string;
    agent_name: string;
    agent_email: string;
    agent_contact_email: string;
    agent_phone: string;
    agent_headshot_url: string;
    listing_mls_id: string;
    address: string;
    city: string;
    state: string;
    price: string;
    beds: string;
    baths: string;
    sqft: string;
    extra_fields: Record<string, string>;
    /** Which design the agent picked; blank on rows predating the gallery. */
    template_variant: string;
    submitted_at: string;
    zip: string;
    sold_price: string;
    sold_date: string;
    /** MLS remarks from the sheet. May be blank. */
    description: string;
    /**
     * Listing photos, from the SHEET only. Lofty blocks Vercel from reading
     * lesliecainrealty.com, so a render must never try to discover these
     * itself — the sweeper writes them into hero_photo/photo_2/photo_3.
     */
    photos: string[];
    /** MLS property type — drives the land fallbacks. */
    property_type: string;
    /** Lot size in acres. Blank on most residential rows. */
    lot_size: string;
    /** Relative Lofty path, so the review email can link the real listing. */
    url_path: string;
};

/** A request that can't be rendered yet, left pending on purpose. */
export type NeedsAttention = {
    request_id: string;
    reason: string;
    agent_name: string;
    listing: string;
};

export type AutoFailed = { request_id: string; reason: string };

/**
 * Reads the Requests tab, resolves everything a fulfillment run needs for
 * each eligible row (service, listing, agent), and immediately flips each
 * one's status to "processing" so a second concurrent poll won't re-claim it.
 *
 * Rows that fail a deterministic check (unknown/not-live service, listing not
 * found) are written straight to "failed" with a reason and returned
 * separately -- no point asking the worker to guess at those.
 */
export async function listAndClaimPendingRequests(options?: {
    /** Stop after claiming this many. Keeps a cron run inside its budget. */
    limit?: number;
    /**
     * When true, a listing with fewer than 3 photos is skipped and left
     * pending instead of being claimed. The fulfillment route sets this: a
     * flyer with empty photo slots is worse than one that arrives late.
     */
    requirePhotos?: boolean;
}): Promise<{
    ready: HydratedRequest[];
    auto_failed: AutoFailed[];
    needs_attention: NeedsAttention[];
}> {
    const rows = await readTab(TABS.requests);
    const services = await getServices();

  const ready: HydratedRequest[] = [];
    const autoFailed: AutoFailed[] = [];
    const needsAttention: NeedsAttention[] = [];
    const limit = options?.limit ?? Infinity;

  for (let i = 1; i < rows.length; i++) {
        if (ready.length >= limit) break;

      const row = padRow(rows[i]);
        const requestId = (row[COL.request_id] ?? "").trim();
        if (!requestId) continue;
        if (!isEligible(row)) continue;

      const sheetRowNumber = i + 1;
        const serviceId = (row[COL.service] ?? "").trim();
        const service = services.find((entry) => entry.service_id === serviceId);


      if (!service || service.status !== "live") {
              const reason = !service
                ? `Unknown service "${serviceId}"`
                : `Service "${serviceId}" is not live yet`;
              const updated = [...row];
              updated[COL.status] = "failed";
              updated[COL.notes] = reason;
              await writeRow(sheetRowNumber, updated);
              autoFailed.push({ request_id: requestId, reason });
              continue;
      }

      const mlsId = (row[COL.listing_mls_id] ?? "").trim();
        const listing =
                service.listing_source !== "none" && mlsId
            ? await findListing(service.listing_source, mlsId)
                  : null;

      if (service.listing_source !== "none" && !listing) {
              const reason = `Listing ${mlsId || "(blank)"} not found in the ${service.listing_source} table`;
              const updated = [...row];
              updated[COL.status] = "failed";
              updated[COL.notes] = reason;
              await writeRow(sheetRowNumber, updated);
              autoFailed.push({ request_id: requestId, reason });
              continue;
      }

      const agentName = (row[COL.agent_name] ?? "").trim();
        const agent = await findAgent(agentName);

      // A URL whose host blocks Vercel is no better than a missing one: it
      // renders as a blank white box on an otherwise finished-looking flyer.
      const { usable: photos, blocked } = checkPhotos(listing?.photos ?? []);

      // Not a failure — the sweeper simply hasn't fed usable photos in yet.
      // Leave the row pending so the next run picks it up untouched, and report
      // it so Bob can handle it by hand if it's urgent.
      /* listing_source "none" means there is no listing behind the request at
         all - the brief maker asks for a town and a price band. Without this
         clause checkPhotos returns an empty list, the row fails the >= 3 test
         forever, and it parks in needs_attention where nothing ever fails
         loudly enough for anyone to notice. */
      if (
        options?.requirePhotos &&
        service.listing_source !== "none" &&
        photos.length < 3
      ) {
              await hold(sheetRowNumber, row, needsAttention, {
                        request_id: requestId,
                        reason: blocked.length
                          ? `${blocked.length} photo(s) are on a host the renderer cannot fetch (${describeBlocked(blocked)}) — the sweeper needs to push these through /api/internal/media`
                          : photos.length === 0
                            ? "No photos on the listing row yet"
                            : `Only ${photos.length} of 3 photos on the listing row`,
                        agent_name: agentName,
                        listing: listing?.address ?? (row[COL.listing_address] ?? ""),
              });
              continue;
      }

      // 22 TAC 535.155(d)(11): copy about a property's value can only run on
      // a disclosed appraisal, and flyer copy derives from the MLS remarks.
      // Held for the desk, not failed -- fix the remarks or clear it by hand.
      const valueHits = findValueLanguage(listing?.description ?? "");
      if (valueHits.length > 0) {
              await hold(sheetRowNumber, row, needsAttention, {
                        request_id: requestId,
                        reason: `Listing copy needs review before advertising (535.155(d)(11)): "${valueHits.join('", "')}"`,
                        agent_name: agentName,
                        listing: listing?.address ?? (row[COL.listing_address] ?? ""),
              });
              continue;
      }

      // The three slots do three different jobs (street / kitchen / living).
      // A listing whose small slots are typed wrong is held rather than
      // rendered: an untyped listing warns and passes, so nothing swept
      // before those columns existed is stranded.
      const slots = checkPhotoRule({
        photo2Type: listing?.photo2Type ?? "",
        photo3Type: listing?.photo3Type ?? "",
        propertyType: listing?.propertyType ?? "",
        description: listing?.description ?? "",
      });
      /* Same reason as the photo gate above: with no listing there are no
         slots to be wrong about. Today an untyped listing passes anyway, but
         that is a property of checkPhotoRule, not a promise it made. */
      if (service.listing_source !== "none" && !slots.ok) {
              await hold(sheetRowNumber, row, needsAttention, {
                        request_id: requestId,
                        reason: `Photo slots need a second look: ${slots.errors.join("; ")}`,
                        agent_name: agentName,
                        listing: listing?.address ?? (row[COL.listing_address] ?? ""),
              });
              continue;
      }

      const claimed = [...row];
        claimed[COL.status] = "processing";
        // Stamped so reclaimStaleProcessing can tell a live claim from one
        // orphaned by a function that died mid-render.
        claimed[COL.notes] = `${CLAIM_PREFIX}${new Date().toISOString()}`;
        await writeRow(sheetRowNumber, claimed);

      ready.push({
              request_id: requestId,
              service_id: serviceId,
              canva_template_id: service.canva_template_id,
              agent_name: agentName,
              agent_email: (row[COL.agent_email] ?? "").trim(),
              /* agent_email above is only a delivery address. The contact block
                 printed on the flyer comes from the roster: redirecting where a file
                 lands must not change how buyers are told to reach the agent. */
              agent_contact_email: agent?.email ?? (row[COL.agent_email] ?? "").trim(),
              agent_phone: agent?.phone ?? "",
              agent_headshot_url: agent?.headshot_url ?? "",
              listing_mls_id: mlsId,
              address: listing?.address ?? (row[COL.listing_address] ?? ""),
              city: listing?.city ?? "",
              state: listing?.state ?? "",
              price: listing?.price ?? "",
              beds: listing?.beds ?? "",
              baths: listing?.baths ?? "",
              sqft: listing?.sqft ?? "",
              extra_fields: parseExtraFields(row[COL.extra_fields] ?? ""),
              template_variant: (row[COL.template_variant] ?? "").trim(),
              submitted_at: row[COL.submitted_at] ?? "",
              zip: listing?.zip ?? "",
              sold_price: listing?.soldPrice ?? "",
              sold_date: listing?.soldDate ?? "",
              description: listing?.description ?? "",
              photos,
              url_path: listing?.url_path ?? "",
              property_type: listing?.propertyType ?? "",
              lot_size: listing?.lotSize ?? "",
      });
  }

  return { ready, auto_failed: autoFailed, needs_attention: needsAttention };
}

export const CLAIM_PREFIX = "claimed ";

/** Marks a notes cell written by `hold`, so it reads as a state and not as
 *  a stray comment -- and so it can never be mistaken for a claim stamp. */
export const HELD_PREFIX = "held \u2014 ";

/**
 * Puts rows orphaned in "processing" back into the queue.
 *
 * A serverless function can die between claiming a row and writing its result
 * -- a timeout, an OOM, a bad deploy. Without this the row sits in
 * "processing" forever and the agent never hears back. Any claim older than
 * maxAgeMinutes is assumed dead and reset to pending, which is safe because
 * re-rendering is idempotent: nothing has been emailed to the agent at that
 * point, and the only cost of a double render is a wasted couple of seconds.
 *
 * Rows already carrying a real output_url are left alone -- those finished.
 */
export async function reclaimStaleProcessing(
    maxAgeMinutes: number,
  ): Promise<string[]> {
    const rows = await readTab(TABS.requests);
    const cutoff = Date.now() - maxAgeMinutes * 60 * 1000;
    const reclaimed: string[] = [];

  for (let i = 1; i < rows.length; i++) {
        const row = padRow(rows[i]);
        const requestId = (row[COL.request_id] ?? "").trim();
        if (!requestId) continue;
        if ((row[COL.status] ?? "").trim().toLowerCase() !== "processing") continue;
        if ((row[COL.output_url] ?? "").trim()) continue;

      const notes = (row[COL.notes] ?? "").trim();
        if (notes.startsWith(CLAIM_PREFIX)) {
              const claimedAt = Date.parse(notes.slice(CLAIM_PREFIX.length));
              // An unparseable stamp is treated as stale; leaving a row stuck is
              // worse than rendering it twice.
              if (Number.isFinite(claimedAt) && claimedAt > cutoff) continue;
        }

      const updated = [...row];
        updated[COL.status] = "pending";
        updated[COL.notes] = "";
        await writeRow(i + 1, updated);
        reclaimed.push(requestId);
  }

  return reclaimed;
}

/**
 * Hands a claim back to the queue.
 *
 * Claiming happens before the browser launches, so anything that kills the
 * whole batch at once -- a Chromium launch failure being the obvious one --
 * would otherwise strand every claimed row in "processing" until the stale
 * sweep 15 minutes later. Releasing them immediately means the next run picks
 * them straight back up.
 */
export async function releaseClaim(requestId: string): Promise<boolean> {
    return patchRequestRow(requestId, { status: "pending", notes: "" });
}

/** Moves a rendered request to awaiting_approval with its flyer URL. */
export async function markAwaitingApproval(
    requestId: string,
    outputUrl: string,
    notes: string,
  ): Promise<boolean> {
    return patchRequestRow(requestId, {
          status: "awaiting_approval",
          output_url: outputUrl,
          notes,
    });
}

/**
 * Writes the worker's final result back to a request row. Only ever touches
 * status/output_url/notes -- columns A-H (everything the portal wrote) are
 * preserved untouched.
 */
export async function completeRequest(
    requestId: string,
    patch: {
          status: Extract<RequestStatus, "complete" | "failed">;
          output_url?: string;
          notes?: string;
    },
  ): Promise<boolean> {
    return patchRequestRow(requestId, patch);
}

/** Reads one request row as an object, keyed by the canonical columns. */
export async function readRequestRow(
    requestId: string,
  ): Promise<Record<string, string> | null> {
    const rows = await readTab(TABS.requests);
    const found = rows.find(
          (row, i) =>
                  i > 0 &&
                  (row[COL.request_id] ?? "").trim().toUpperCase() ===
                    requestId.toUpperCase(),
        );
    if (!found) return null;

  const padded = padRow(found);
    return Object.fromEntries(
          REQUEST_COLS.map((name, index) => [name, (padded[index] ?? "").trim()]),
        );
}

async function patchRequestRow(
    requestId: string,
    patch: {
          status: RequestStatus;
          output_url?: string;
          notes?: string;
    },
  ): Promise<boolean> {
    const rows = await readTab(TABS.requests);
    const idx = rows.findIndex(
          (row, i) =>
                  i > 0 &&
                  (row[COL.request_id] ?? "").toUpperCase() === requestId.toUpperCase(),
        );
    if (idx < 1) return false;

  const updated = padRow(rows[idx]);
    updated[COL.status] = patch.status;
    if (patch.output_url !== undefined) updated[COL.output_url] = patch.output_url;
    if (patch.notes !== undefined) updated[COL.notes] = patch.notes;

  await writeRow(idx + 1, updated);
    return true;
}
