import { NextResponse } from "next/server";
import { openClosings } from "@/lib/clients/data";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Typeahead source for the "Which closing?" field.
 *
 * Unlike the agent and listing lookups this answers an empty query, because an
 * empty query is the useful case here: it lists the closings nobody has recorded
 * a client against yet, newest first. An agent opening the form should see the
 * work outstanding without having to guess at an address.
 *
 * On failure it still returns an `options` array so the form's fetch logic does
 * not have to special-case the shape, but the status is 503 and the cause is
 * logged. An archive outage should look different from "no such closing".
 */
export async function GET(request: Request) {
  const query = (new URL(request.url).searchParams.get("q") ?? "").trim();

  try {
    const closings = await openClosings(query);
    return NextResponse.json({
      options: closings.map((closing) => ({
        id: closing.mls_id,
        primary: [closing.address, closing.city].filter(Boolean).join(", "),
        secondary: [
          closing.closed_on ? `closed ${closing.closed_on}` : "",
          closing.recorded > 0
            ? `${closing.recorded} client already recorded`
            : "",
        ]
          .filter(Boolean)
          .join(" · "),
      })),
    });
  } catch (caught) {
    console.error("Closing typeahead failed:", caught);
    return NextResponse.json(
      { options: [], error: "Closings lookup failed." },
      { status: 503 },
    );
  }
}
