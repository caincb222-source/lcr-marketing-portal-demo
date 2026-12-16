import { NextResponse } from "next/server";
import { searchAgents } from "@/lib/data";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Typeahead source for the "Your name" field.
 *
 * Requires two characters before it returns anything, so the endpoint can't be
 * used to dump the whole roster in one call. The emails it returns are the
 * agents' published business addresses — the same ones on lesliecainrealty.com
 * — and the form needs them to pre-fill the delivery field.
 *
 * On failure this still returns an `options` array so the form's fetch logic
 * doesn't have to special-case the shape, but the status is 503 and the cause
 * is logged. A roster outage should look different from "no such agent" — the
 * old version returned an empty 200 and made a broken sheet indistinguishable
 * from a typo.
 */
export async function GET(request: Request) {
    const query = (new URL(request.url).searchParams.get("q") ?? "").trim();

  if (query.length < 2) {
        return NextResponse.json({ options: [] });
  }

  try {
        const agents = await searchAgents(query);
        return NextResponse.json({
                options: agents.map((agent) => ({
                          id: agent.agent_name,
                          primary: agent.agent_name,
                          secondary: agent.email,
                })),
        });
  } catch (caught) {
        console.error("Agent typeahead failed:", caught);
        return NextResponse.json(
          { options: [], error: "Roster lookup failed." },
          { status: 503 },
              );
  }
}
