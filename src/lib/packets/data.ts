import "server-only";
import { getServices } from "@/lib/data";
import { TEMPLATE_VARIANTS, type ServiceId } from "@/lib/templates/registry";
import {
  closingsFor,
  closingTowns,
  findBand,
  type ClosingsSlice,
} from "@/lib/market/closings";
import { PRICE_BANDS } from "@/lib/market/stats";

/**
 * The pre-listing packet -- what an agent sends a seller before the listing
 * appointment.
 *
 * Owner's call, 2026-08-27: proof, not pitch. Every page is either something
 * the portal demonstrably does or a number out of the closing archive. That
 * rules out the usual pre-listing copy, and it rules it out on purpose --
 * "aggressive marketing" is a claim, "here are the ten pieces your listing
 * gets and here is the software that builds them" is a fact.
 *
 * So the marketing section is not written here at all. It is read from the
 * Services tab at request time. Turn a service off and it stops appearing in
 * the packet the same afternoon, which is the only way a promise like this
 * stays true without anyone maintaining it.
 */

export type PacketRequest = {
  sellerName: string;
  propertyAddress: string;
  town: string;
  bandLabel: string;
};

export type MarketingAsset = {
  name: string;
  description: string;
  /** Design names the agent can actually choose between, if more than one. */
  variants: string[];
};

export type PacketData = {
  request: PacketRequest;
  /** Canonical band label, resolved from whatever the form supplied. */
  bandLabel: string;
  assets: MarketingAsset[];
  closings: ClosingsSlice;
  generatedOn: string;
};

/** The five price bands, for the form's picker. */
export function bandOptions(): string[] {
  return PRICE_BANDS.map((band) => band.label);
}

/** Towns LCR has actually closed in, most closings first. */
export async function townOptions(): Promise<string[]> {
  return await closingTowns();
}

/**
 * The marketing every LCR listing gets, read off the live Services tab.
 *
 * listing_source "none" is excluded: those are the Data Tools, which answer a
 * question rather than market a listing, and a seller reading this packet is
 * being told what happens to THEIR house.
 */
async function marketingAssets(): Promise<MarketingAsset[]> {
  const services = await getServices();

  return services
    .filter(
      (service) =>
        service.status === "live" && service.listing_source !== "none",
    )
    .sort((a, b) => Number(a.sort_order ?? 0) - Number(b.sort_order ?? 0))
    .map((service) => ({
      name: service.display_name,
      description: service.description,
      variants: (TEMPLATE_VARIANTS[service.service_id as ServiceId] ?? []).map(
        (entry) => entry.name,
      ),
    }));
}

/**
 * Everything the packet needs.
 *
 * An unresolvable band throws rather than falling back to a neighbouring one:
 * handing a seller the wrong price range is worse than handing them nothing,
 * and the fulfillment route files the failure with the reason attached.
 */
export async function buildPacketData(
  request: PacketRequest,
): Promise<PacketData> {
  const band = findBand(request.bandLabel);
  if (!band) {
    throw new Error(`Unknown price range "${request.bandLabel || "(blank)"}"`);
  }
  if (!request.town.trim()) {
    throw new Error("No town on the request");
  }

  const [assets, closings] = await Promise.all([
    marketingAssets(),
    closingsFor(request.town, band.label),
  ]);

  return {
    request,
    bandLabel: band.label,
    assets,
    closings,
    generatedOn: closings.generatedOn,
  };
}
