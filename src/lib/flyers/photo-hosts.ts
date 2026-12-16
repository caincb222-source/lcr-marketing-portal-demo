/**
 * Which photo URLs a Vercel function can actually load.
 *
 * Measured from a deployed preview on 2026-08-21, not assumed:
 *
 *   img.chime.me    BLOCKED   returned nothing
 *   cdn.lofty.com   OK        image/jpeg, 41,772 bytes
 *   lesliecainrealty.com  BLOCKED  2.7KB Cloudflare challenge
 *
 * So agent headshots (cdn.lofty.com) hotlink fine, but MLS gallery photos on
 * img.chime.me do not. The sweeper's job is to push those bytes through
 * /api/internal/media and store the Blob URL instead.
 *
 * This guard exists because the failure mode is silent and ugly: a blocked
 * photo renders as a blank white box, and we'd email Bob a broken proof that
 * looks finished. Treating a blocked URL exactly like a missing one keeps the
 * request pending and visible instead.
 */

/** Hosts a deployed function cannot fetch images from. */
export const BLOCKED_PHOTO_HOSTS = [
  "img.chime.me",
  "cdn.chime.me",
  "www.lesliecainrealty.com",
  "lesliecainrealty.com",
];

export function isBlockedPhotoHost(url: string): boolean {
  const trimmed = (url ?? "").trim();
  if (!trimmed) return false;
  try {
    return BLOCKED_PHOTO_HOSTS.includes(new URL(trimmed).hostname.toLowerCase());
  } catch {
    // An unparseable value is not a usable photo either.
    return true;
  }
}

export type PhotoCheck = {
  /** Photos the renderer can actually load. */
  usable: string[];
  /** Photos rejected because their host blocks us. */
  blocked: string[];
};

export function checkPhotos(urls: string[]): PhotoCheck {
  const usable: string[] = [];
  const blocked: string[] = [];

  for (const raw of urls) {
    const url = (raw ?? "").trim();
    if (!url) continue;
    if (isBlockedPhotoHost(url)) blocked.push(url);
    else usable.push(url);
  }

  return { usable, blocked };
}

/** Short host summary for a "needs manual handling" line. */
export function describeBlocked(blocked: string[]): string {
  const hosts = [
    ...new Set(
      blocked.map((url) => {
        try {
          return new URL(url).hostname;
        } catch {
          return "invalid-url";
        }
      }),
    ),
  ];
  return hosts.join(", ");
}
