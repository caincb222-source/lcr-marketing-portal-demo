import "server-only";

/**
 * Which office a town belongs to.
 *
 * This table is not new. It is the routing Bob wrote for the Google Business
 * Profile scheduler, reused verbatim so a client is never asked to review one
 * office about a house the other office sold. Assignment is by nearest office
 * rather than by city name, which is why Longview sits under Tyler.
 *
 * The two rules from that document are load-bearing here too:
 *
 *   - A town that is not listed is NOT defaulted to Tyler. It is reported as
 *     unrouted, because guessing sends a client to the wrong profile and there
 *     is no way to tell afterwards that it happened.
 *   - DFW and anything outside East Texas is out of market entirely.
 *
 * The review links are the real ones off each Business Profile, read out of the
 * page rather than transcribed — the Lindale id contains a lowercase "l" that
 * is indistinguishable from a capital "I" in Google's own font.
 */

export type Office = "tyler" | "lindale";

export type OfficeDetail = {
  key: Office;
  name: string;
  address: string;
  phone: string;
  reviewUrl: string;
};

export const OFFICES: Record<Office, OfficeDetail> = {
  tyler: {
    key: "tyler",
    name: "Tyler",
    address: "4208 Old Bullard Rd, Tyler, TX 75701",
    phone: "(430) 235-2135",
    reviewUrl: "https://g.page/r/Can865gWVkG_EBM/review",
  },
  lindale: {
    key: "lindale",
    name: "Lindale",
    address: "403 W Hubbard St, Lindale, TX 75771",
    phone: "(903) 594-8721",
    reviewUrl: "https://g.page/r/CUS9VKzvnTlaEBM/review",
  },
};

const LINDALE_TOWNS = [
  "lindale", "hideaway", "mineola", "hawkins", "van", "grand saline",
  "big sandy", "winnsboro", "quitman", "alba", "canton", "emory",
  "wills point", "fruitvale", "mt vernon", "saltillo", "scroggins",
  "pittsburg", "commerce", "ben wheeler", "gilmer",
];

const TYLER_TOWNS = [
  "tyler", "bullard", "whitehouse", "flint", "chandler", "troup", "arp",
  "winona", "overton", "jacksonville", "longview", "kilgore", "rusk",
  "athens", "frankston", "palestine", "tennessee colony", "hallsville",
];

/** Out of market. Never contacted from either profile. */
const OUT_OF_MARKET = ["garland", "lewisville", "mckinney", "prosper", "dallas", "plano"];

function normalise(city: string): string {
  return (city ?? "").trim().toLowerCase().replace(/\s+/g, " ");
}

export type Routing =
  | { ok: true; office: OfficeDetail }
  | { ok: false; reason: "out_of_market" | "unknown_town"; city: string };

export function routeCity(city: string): Routing {
  const target = normalise(city);
  if (!target) return { ok: false, reason: "unknown_town", city };

  if (OUT_OF_MARKET.includes(target)) {
    return { ok: false, reason: "out_of_market", city };
  }
  if (LINDALE_TOWNS.includes(target)) {
    return { ok: true, office: OFFICES.lindale };
  }
  if (TYLER_TOWNS.includes(target)) {
    return { ok: true, office: OFFICES.tyler };
  }
  return { ok: false, reason: "unknown_town", city };
}
