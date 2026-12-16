import { NextResponse } from "next/server";
import { currentIdentity, signedOut, withFreshSession } from "@/lib/auth/require";
import {
  createOpenHouse,
  ListingNotOursError,
  openHousesBy,
} from "@/lib/openhouse/data";
import { deskToken, DeskSecretMissingError } from "@/lib/openhouse/desk";
import { SheetNotConfiguredError } from "@/lib/sheets";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function str(body: Record<string, unknown>, key: string): string {
  const value = body[key];
  return typeof value === "string" ? value.trim() : "";
}

/**
 * The open houses this agent is running.
 *
 * Whose they are is read off the session, not off a query string. Each row
 * carries the desk token that unlocks its guest list, so answering this for
 * anybody who asked would hand over every visitor's phone number.
 */
export async function GET(request: Request) {
  const identity = await currentIdentity(request);
  if (!identity) return signedOut();

  try {
    const houses = await openHousesBy(identity.agent_name);
    return withFreshSession(
      NextResponse.json({
        open_houses: houses.map((house) => ({
          ...house,
          desk: deskToken(house.code),
        })),
      }),
      identity,
    );
  } catch (caught) {
    if (caught instanceof SheetNotConfiguredError) {
      return NextResponse.json({ error: caught.message }, { status: 503 });
    }
    if (caught instanceof DeskSecretMissingError) {
      return NextResponse.json({ error: caught.message }, { status: 503 });
    }
    console.error("Listing open houses failed:", caught);
    return NextResponse.json({ error: "Could not load those." }, { status: 500 });
  }
}

/**
 * Open a sign-in for a listing.
 *
 * The hosting agent comes from the session rather than the form, for the reason
 * the whole feature exists: the name on this record is the answer to "whose
 * lead was that?" three months from now, and an answer anybody could have typed
 * is not an answer at all.
 */
export async function POST(request: Request) {
  /* The hosting agent is the lead-ownership record. It is the one field on this
     form that must not be typeable. */
  const identity = await currentIdentity(request);
  if (!identity) return signedOut();
  if (identity.role === "staff") {
    return NextResponse.json(
      { error: "An open house is hosted by an agent." },
      { status: 403 },
    );
  }

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Could not read that." }, { status: 400 });
  }

  const mlsId = str(body, "mlsId");
  const heldOn = str(body, "heldOn");
  const notes = str(body, "notes");

  if (!mlsId) {
    return NextResponse.json(
      { error: "Pick the listing you are holding open." },
      { status: 400 },
    );
  }

  try {
    const house = await createOpenHouse({
      createdBy: identity.agent_name,
      mlsId,
      heldOn,
      notes,
    });

    return withFreshSession(
      NextResponse.json({
        ok: true,
        open_house: house,
        desk: deskToken(house.code),
      }),
      identity,
    );
  } catch (caught) {
    if (caught instanceof ListingNotOursError) {
      return NextResponse.json({ error: caught.message }, { status: 400 });
    }
    if (caught instanceof SheetNotConfiguredError) {
      return NextResponse.json({ error: caught.message }, { status: 503 });
    }
    if (caught instanceof DeskSecretMissingError) {
      return NextResponse.json({ error: caught.message }, { status: 503 });
    }
    console.error("Creating an open house failed:", caught);
    return NextResponse.json(
      { error: "Could not open that sign-in. Try again in a minute." },
      { status: 500 },
    );
  }
}
