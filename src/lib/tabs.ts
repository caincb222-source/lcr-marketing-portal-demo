import type { Service } from "@/lib/types";

/**
 * Which of the portal's three galleries a service belongs to.
 *
 * Kept in one file because three pages and the nav all have to agree. When
 * this was two filters written out twice, a request page lit the wrong tab
 * within a day of the second gallery existing.
 *
 * The split is: does the piece start from a listing? If yes it is a flyer.
 * If not, `category` decides which of the two listing-less galleries it is
 * in -- a market brief answers a question from the archive, a pre-listing
 * packet is a seller-facing document for a house that is not listed yet.
 */

export const DATA_TOOL_CATEGORY = "data";
export const LISTING_TOOL_CATEGORY = "listing";

/** Starts from a listing. The Flyer Fill Outs gallery. */
export function isFlyerService(service: Service): boolean {
  return service.listing_source !== "none";
}

/** Answers a question from LCR's own closings. The Data Tools gallery. */
export function isDataTool(service: Service): boolean {
  return (
    service.listing_source === "none" &&
    service.category === DATA_TOOL_CATEGORY
  );
}

/** Seller-facing, for a house that is not listed yet. Listing Tools. */
export function isListingTool(service: Service): boolean {
  return (
    service.listing_source === "none" &&
    service.category === LISTING_TOOL_CATEGORY
  );
}

/**
 * Request pages live under /request/<service_id> whichever gallery they
 * belong to, and the nav is a client component: it cannot look the service up
 * to ask which. Listing the ids is the honest version of a lookup we cannot
 * do there -- a tool missing from these lists still works, it just lights the
 * wrong tab while somebody fills its form.
 */
export const DATA_TOOL_SERVICE_IDS = [
  "brief_maker",
  "area_guide",
  "relocation_guide",
];
export const LISTING_TOOL_SERVICE_IDS = ["pre_listing_packet"];
