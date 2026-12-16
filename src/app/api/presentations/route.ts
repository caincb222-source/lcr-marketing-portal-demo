import { NextResponse } from "next/server";
import { currentIdentity, signedOut, withFreshSession } from "@/lib/auth/require";
import {
  createPresentation,
  presentationsBy,
} from "@/lib/presentations/data";
import { bandOptions, townOptions } from "@/lib/packets/data";
import { SheetNotConfiguredError } from "@/lib/sheets";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function str(body: Record<string, unknown>, key: string): string {
  const value = body[key];
  return typeof value === "string" ? value.trim() : "";
}

/** This agent's own shared links, and what the pickers should offer. */
export async function GET(request: Request) {
  const identity = await currentIdentity(request);
  if (!identity) return signedOut();

  try {
    const [mine, towns] = await Promise.all([
      presentationsBy(identity.agent_name),
      townOptions(),
    ]);
    return withFreshSession(
      NextResponse.json({ presentations: mine, towns, bands: bandOptions() }),
      identity,
    );
  } catch (caught) {
    if (caught instanceof SheetNotConfiguredError) {
      return NextResponse.json({ error: caught.message }, { status: 503 });
    }
    console.error("Listing presentations failed:", caught);
    return NextResponse.json({ error: "Could not load those." }, { status: 500 });
  }
}

/**
 * Create a link to share with one seller.
 *
 * The town and the price band are the only two inputs that change what the
 * seller sees, because they are what selects the slice of our own closings.
 * Everything else on the page is either the seller's own name or read live off
 * the Services tab.
 */
export async function POST(request: Request) {
  const identity = await currentIdentity(request);
  if (!identity) return signedOut();
  if (identity.role === "staff") {
    return NextResponse.json(
      { error: "A listing presentation is given by the agent whose name is on it." },
      { status: 403 },
    );
  }

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Could not read that." }, { status: 400 });
  }

  const sellerName = str(body, "sellerName");
  const address = str(body, "address");
  const town = str(body, "town");
  const bandLabel = str(body, "bandLabel");

  if (!town) {
    return NextResponse.json({ error: "Which town?" }, { status: 400 });
  }
  if (!bandLabel) {
    return NextResponse.json(
      { error: "Roughly what do you expect it to list for?" },
      { status: 400 },
    );
  }
  /* Checked here rather than at read time. A link that turns out to be broken
     in front of a seller is the worst possible moment to find out the band was
     not one we recognise. */
  if (!bandOptions().includes(bandLabel)) {
    return NextResponse.json(
      { error: "That is not one of the price ranges." },
      { status: 400 },
    );
  }

  try {
    const record = await createPresentation({
      createdBy: identity.agent_name,
      sellerName,
      address,
      town,
      bandLabel,
    });
    return withFreshSession(
      NextResponse.json({ ok: true, presentation: record }),
      identity,
    );
  } catch (caught) {
    if (caught instanceof SheetNotConfiguredError) {
      return NextResponse.json({ error: caught.message }, { status: 503 });
    }
    console.error("Creating a listing presentation failed:", caught);
    return NextResponse.json(
      { error: "Could not make that link. Try again in a minute." },
      { status: 500 },
    );
  }
}
