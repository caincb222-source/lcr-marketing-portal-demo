import { NextResponse } from "next/server";
import { findAgent, findPublicListing } from "@/lib/data";
import { enqueue } from "@/lib/mail/queue";
import {
  AlreadySignedInError,
  findOpenHouse,
  isSignInOpen,
  looksLikeEmail,
  OpenHouseFullError,
  recordVisit,
} from "@/lib/openhouse/data";
import { buildSequence, sequencePlan } from "@/lib/openhouse/sequence";
import { SheetNotConfiguredError } from "@/lib/sheets";
import type { Listing } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ code: string }> };

function str(body: Record<string, unknown>, key: string): string {
  const value = body[key];
  return typeof value === "string" ? value.trim() : "";
}

/**
 * A visitor signs in.
 *
 * The order of what happens here is the whole point of the feature, so it is
 * worth saying plainly: the row is written first, and everything else is
 * optional. If the mail queue fell over, if the roster lookup failed, if the
 * listing has since left the feed — the sign-in is still recorded, still
 * stamped with the hosting agent, and still ours. Nothing downstream is allowed
 * to cost us the lead.
 */
export async function POST(request: Request, { params }: Params) {
  const { code } = await params;

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Could not read that." }, { status: 400 });
  }

  const visitorName = str(body, "visitorName");
  const email = str(body, "email");
  const phone = str(body, "phone");
  const theirAgent = str(body, "theirAgent");
  const timeframe = str(body, "timeframe");
  const notes = str(body, "notes");
  const hasAgent = body.hasAgent === true;
  const answeredAgentQuestion = typeof body.hasAgent === "boolean";
  const consent = body.consent === true;

  if (!visitorName) {
    return NextResponse.json({ error: "We need a name." }, { status: 400 });
  }
  if (!looksLikeEmail(email)) {
    return NextResponse.json(
      { error: "That email address does not look right." },
      { status: 400 },
    );
  }
  if (!answeredAgentQuestion) {
    return NextResponse.json(
      { error: "Let us know whether you are already working with an agent." },
      { status: 400 },
    );
  }

  try {
    const house = await findOpenHouse(code);
    if (!house) {
      return NextResponse.json(
        { error: "That sign-in code is not one of ours." },
        { status: 404 },
      );
    }
    if (!isSignInOpen(house)) {
      return NextResponse.json(
        { error: "This sign-in is closed. Please see the agent." },
        { status: 409 },
      );
    }

    const plan = sequencePlan({ hasAgent, consent });

    const visit = await recordVisit({
      house,
      visitorName,
      email,
      phone,
      hasAgent,
      theirAgent,
      timeframe,
      consent,
      queuedNote: plan.note,
      notes,
    });

    const host = await findAgent(house.created_by).catch(() => null);

    let queued = 0;
    if (plan.queue) {
      try {
        /* Only advertise a listing we are still carrying. Two days and five
           days both sit comfortably inside the ten-day windows in
           535.155(d)(14) and (d)(15), so a house that goes under contract
           tomorrow is not a problem; a house that was never in our feed is. */
        const found = await findPublicListing(house.mls_id);
        const listing =
          found && found.source === "active" ? (found.record as Listing) : null;

        const decision = buildSequence(visit, listing, host);
        if (decision.queue) {
          const ids = await enqueue(decision.items);
          queued = ids.length;
        }
      } catch (caught) {
        // The sign-in is already saved. A queue failure is a thing to fix on
        // Monday, not a reason to tell somebody standing in a kitchen that
        // their name did not go through.
        console.error("Queueing the open-house sequence failed:", caught);
      }
    }

    return NextResponse.json({
      ok: true,
      agent: { name: house.created_by, phone: host?.phone ?? "" },
      address: house.address,
      /* What we will and will not do next, so the confirmation screen can say
         it in plain words rather than implying something warmer. */
      follow_up: plan.reason,
      queued,
    });
  } catch (caught) {
    if (caught instanceof AlreadySignedInError) {
      return NextResponse.json({ error: caught.message }, { status: 409 });
    }
    if (caught instanceof OpenHouseFullError) {
      return NextResponse.json({ error: caught.message }, { status: 409 });
    }
    if (caught instanceof SheetNotConfiguredError) {
      return NextResponse.json({ error: caught.message }, { status: 503 });
    }
    console.error("Open-house sign-in failed:", caught);
    return NextResponse.json(
      { error: "Could not save that. Please tell the agent." },
      { status: 500 },
    );
  }
}
