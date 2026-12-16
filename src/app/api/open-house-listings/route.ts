import { NextResponse } from "next/server";
import { searchListings } from "@/lib/data";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Typeahead source for "which house are you holding open".
 *
 * Its own route rather than a reuse of /api/listings, because that one decides
 * which table to search from a service's listing_source column — it answers
 * "what can this service be ordered for". This one always searches the active
 * listings, because an open house is held in a house that is for sale, and that
 * should not become false the day somebody edits a row in the Services tab.
 */
export async function GET(request: Request) {
  const query = (new URL(request.url).searchParams.get("q") ?? "").trim();
  if (query.length < 2) return NextResponse.json({ options: [] });

  try {
    const listings = await searchListings("active", query);
    return NextResponse.json({
      options: listings.map((listing) => ({
        id: listing.mls_id,
        primary: listing.address,
        secondary: [
          [listing.city, listing.state].filter(Boolean).join(", "),
          listing.price,
        ]
          .filter(Boolean)
          .join("  ·  "),
      })),
    });
  } catch (caught) {
    console.error("Open-house listing typeahead failed:", caught);
    return NextResponse.json(
      { options: [], error: "Listing lookup failed." },
      { status: 503 },
    );
  }
}
