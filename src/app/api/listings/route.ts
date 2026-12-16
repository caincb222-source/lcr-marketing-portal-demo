import { NextResponse } from "next/server";
import { getServices, searchListings } from "@/lib/data";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Typeahead source for the listing field.
 *
 * Which table gets searched is decided by the service's listing_source column
 * in the Sheet (active / sold / none) — never hardcoded here, so adding a
 * service that searches sold listings is a data change, not a code change.
 *
 * A genuinely empty result and a broken sheet used to look identical from the
 * form's side. They don't any more: a lookup failure returns 503 and gets
 * logged, while an unknown or non-live service still returns an ordinary
 * empty 200. The `options` key is always present so callers never have to
 * branch on the shape.
 */
export async function GET(request: Request) {
    const params = new URL(request.url).searchParams;
    const query = (params.get("q") ?? "").trim();
    const serviceId = (params.get("service") ?? "").trim();

  if (query.length < 2 || !serviceId) {
        return NextResponse.json({ options: [] });
  }

  try {
        const services = await getServices();
        const service = services.find((entry) => entry.service_id === serviceId);
        if (!service || service.status !== "live") {
                return NextResponse.json({ options: [] });
        }

      const listings = await searchListings(service.listing_source, query);

      return NextResponse.json({
              options: listings.map((listing) => {
                        const stats = [
                                    listing.beds && `${listing.beds} bd`,
                                    listing.baths && `${listing.baths} ba`,
                                    listing.sqft && `${Number(listing.sqft).toLocaleString("en-US")} sqft`,
                                  ]
                          .filter(Boolean)
                          .join(" · ");

                                            const secondary = [
                                                        [listing.city, listing.state].filter(Boolean).join(", "),
                                                        listing.price,
                                                        stats,
                                                      ]
                          .filter(Boolean)
                          .join("  ·  ");

                                            return {
                                                        id: listing.mls_id,
                                                        primary: listing.address,
                                                        secondary,
                                            };
              }),
      });
  } catch (caught) {
        console.error("Listing typeahead failed:", caught);
        return NextResponse.json(
          { options: [], error: "Listing lookup failed." },
          { status: 503 },
              );
  }
}
