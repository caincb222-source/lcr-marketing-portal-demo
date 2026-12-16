import "server-only";
import { readTab, rowsToObjects } from "@/lib/sheets";
import { TABS } from "@/lib/schema";
import { getServices } from "@/lib/data";
import type { HydratedRequest } from "@/lib/worker";

/**
* Photos and MLS remarks for a listing, read off the public LCR site.
*
* The sheet carries neither: Lofty's CSV export has no photo column and no
* structured "features" field, so both used to be supplied by hand on every
* flyer. Adding sheet columns would go stale immediately -- the listing
* sweeper rewrites those tabs on every run -- so instead the listing's own
* detail page is the source of truth, read at fulfillment time.
*
* IMPORTANT, measured 2026-08-15: the LCR site (Lofty/Chime) will not serve
* that page to this server. A request from Vercel comes back 200 with a ~2.8KB
* stub instead of the real ~48KB document -- no JSON-LD, no photos, no
* remarks -- and browser-shaped headers do not change it, so it reads as an
* IP-level block on cloud hosts rather than a user-agent check. The same URL
* from an ordinary client returns everything.
*
* So this module is best-effort. It always returns `listing_url`, and when it
* cannot read the page itself it says so in `media_error`. The fulfillment
* worker is expected to fetch `listing_url` on its own and pull the photos and
* remarks from there -- see the lcr-portal-fulfillment skill. If Lofty ever
* stops blocking us, this starts populating photos/description on its own and
* the worker's fallback simply stops being needed.
*/

const SITE_ORIGIN = "https://www.lesliecainrealty.com";
const FETCH_TIMEOUT_MS = 10000;

/** Present as a browser. Doesn't currently defeat the block, but costs nothing. */
const BROWSER_HEADERS: Record<string, string> = {
  "user-agent":
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36",
  accept:
    "text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8",
  "accept-language": "en-US,en;q=0.9",
};

/** The flyer needs three; keeping a few spares beats returning all thirty. */
const MAX_PHOTOS = 12;

export type ListingMedia = {
  /** Absolute URL of the listing's public detail page. Always set. */
  listing_url: string;
  /** Full-resolution photo URLs, hero first. Empty when none could be read. */
  photos: string[];
  /** How many were found before the MAX_PHOTOS cap. */
  photos_available: number;
  /** MLS public remarks, or "" when the page couldn't be read. */
  description: string;
  /** Why media is missing. When set, read listing_url yourself. */
  media_error?: string;
};

export type HydratedRequestWithMedia = HydratedRequest & ListingMedia;

function emptyMedia(listingUrl: string, error?: string): ListingMedia {
  const base: ListingMedia = {
    listing_url: listingUrl,
    photos: [],
    photos_available: 0,
    description: "",
  };
  return error ? { ...base, media_error: error } : base;
}

function stripMarkup(value: string): string {
  return value
  .replace(/<[^>]+>/g, " ")
  .replace(/&quot;/g, '"')
  .replace(/&#39;/g, "'")
  .replace(/&apos;/g, "'")
  .replace(/&nbsp;/g, " ")
  .replace(/&lt;/g, "<")
  .replace(/&gt;/g, ">")
  .replace(/&amp;/g, "&")
  .replace(/\s+/g, " ")
  .trim();
}

/**
* A real, print-usable MLS photo.
*
* Two things this deliberately excludes. Chime serves several renditions per
* photo and only "original_" is full size -- "w600_original_" is a 600px webp
* that looks soft blown up on a flyer. And MLS photos always live on
* img.chime.me, while cdn.lofty.com serves site furniture (the header image,
* agent headshots). That origin check matters: a delisted property returns
* HTTP 410 with the LCR site's own banner as its og:image, which would
* otherwise sail through as a "hero photo" and land on a real flyer.
*/
function isPropertyPhoto(url: string): boolean {
  return (
    url.indexOf("https://img.chime.me/") === 0 &&
    url.indexOf("/original_") !== -1
    );
}

function readJsonLd(
  html: string,
  ): { photos: string[]; description: string } | null {
  const pattern =
    /<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
  let block: RegExpExecArray | null;

while ((block = pattern.exec(html)) !== null) {
  let parsed: unknown;
  try {
    parsed = JSON.parse(block[1]);
  } catch {
    continue;
  }

  const nodes: unknown[] = Array.isArray(parsed) ? parsed : [parsed];
  for (const node of nodes) {
    if (typeof node !== "object" || node === null) continue;
    const record = node as Record<string, unknown>;
    if (record["@type"] !== "RealEstateListing") continue;

  const image = record.image;
    const photos: string[] = Array.isArray(image)
    ? image.filter((url): url is string => typeof url === "string")
      : typeof image === "string"
    ? [image]
      : [];
    const description =
      typeof record.description === "string" ? record.description : "";

  if (photos.length > 0 || description) return { photos, description };
  }
}

return null;
}

function readFallbackPhotos(html: string): string[] {
  const hero = html.match(
    /<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)["']/i,
    );
  const found = html.match(/https:\/\/img\.chime\.me\/[^"'\\\s)]+/g) ?? [];
  // The hero goes first, but it gets the same vetting as everything else.
const ordered = (hero ? [hero[1]] : []).concat(found);
  return Array.from(new Set(ordered.filter(isPropertyPhoto)));
}

/** The page prints full remarks here; JSON-LD truncates them at 500 chars. */
function readFallbackDescription(html: string): string {
  const match = html.match(
    /<div class="info-content read-more-content"><span class="info-data">([\s\S]*?)<\/span>/i,
    );
  return match ? stripMarkup(match[1]) : "";
}

export async function fetchListingMedia(
  listingUrl: string,
  ): Promise<ListingMedia> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  let html: string;

try {
  const response = await fetch(listingUrl, {
    signal: controller.signal,
    cache: "no-store",
    headers: BROWSER_HEADERS,
  });
  if (!response.ok) {
    return emptyMedia(
      listingUrl,
      `Listing page returned HTTP ${response.status}.`,
      );
  }
  html = await response.text();
} catch (caught) {
  const reason = caught instanceof Error ? caught.message : String(caught);
  return emptyMedia(listingUrl, `Could not load listing page: ${reason}`);
} finally {
  clearTimeout(timer);
}

const structured = readJsonLd(html);
  const structuredPhotos = (structured?.photos ?? []).filter(isPropertyPhoto);
  const photos =
    structuredPhotos.length > 0 ? structuredPhotos : readFallbackPhotos(html);

const structuredDescription = structured?.description ?? "";
  const fallbackDescription = readFallbackDescription(html);

if (photos.length === 0) {
  // Byte count on purpose: this is how you tell the cloud-host block (a few
  // KB) from a listing that genuinely has no photos (a full-size document).
  return emptyMedia(
    listingUrl,
    `Listing page unreadable from the server (${html.length} bytes, no photos). Fetch listing_url yourself.`,
    );
}

return {
  listing_url: listingUrl,
  photos: photos.slice(0, MAX_PHOTOS),
  photos_available: photos.length,
  // JSON-LD caps the description at 500 chars, so prefer the longer one.
  description:
    fallbackDescription.length > structuredDescription.length
  ? fallbackDescription
    : structuredDescription,
};
}

/** mls_id -> url_path for one listings tab. */
async function readUrlPaths(
  source: "active" | "sold",
  ): Promise<Map<string, string>> {
  const tab = source === "sold" ? TABS.soldListings : TABS.listings;
  const records = rowsToObjects(await readTab(tab));
  const index = new Map<string, string>();

for (const record of records) {
  const mlsId = (record.mls_id ?? "").trim();
  const urlPath = (record.url_path ?? "").trim();
  if (mlsId && urlPath) index.set(mlsId, urlPath);
}

return index;
}

/**
* Adds photos + remarks to each claimed request. Deliberately non-fatal: an
* unreadable listing page yields a media_error on that one request rather
* than failing the whole poll.
*/
export async function attachListingMedia(
  items: HydratedRequest[],
  ): Promise<HydratedRequestWithMedia[]> {
  if (items.length === 0) return [];

const services = await getServices();
  const indexes = new Map<string, Map<string, string>>();
  const enriched: HydratedRequestWithMedia[] = [];

for (const item of items) {
  const service = services.find(
    (entry) => entry.service_id === item.service_id,
    );
  const source = service?.listing_source;

  if (source !== "active" && source !== "sold") {
    enriched.push({ ...item, ...emptyMedia("") });
    continue;
  }

  let index = indexes.get(source);
  if (!index) {
    index = await readUrlPaths(source);
    indexes.set(source, index);
  }

  const urlPath = index.get(item.listing_mls_id.trim()) ?? "";
  if (!urlPath.startsWith("/")) {
    enriched.push({
      ...item,
      ...emptyMedia(
        "",
        `No url_path recorded for MLS ${item.listing_mls_id}.`,
        ),
    });
    continue;
  }

  const listingUrl = SITE_ORIGIN + urlPath;
  enriched.push({ ...item, ...(await fetchListingMedia(listingUrl)) });
}

return enriched;
}
