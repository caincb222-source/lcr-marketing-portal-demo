import { NextResponse } from "next/server";
import {
  ClosingNotFoundError,
  looksLikeEmail,
  recordClient,
  type ClosingSide,
} from "@/lib/clients/data";
import { currentIdentity, signedOut, withFreshSession } from "@/lib/auth/require";
import { SheetNotConfiguredError } from "@/lib/sheets";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const SIDES: ClosingSide[] = ["seller", "buyer", "both"];

function str(body: Record<string, unknown>, key: string): string {
  const value = body[key];
  return typeof value === "string" ? value.trim() : "";
}

/**
 * Record one client against one closing.
 *
 * Everything is checked again here rather than trusted from the form. Who is
 * recording it comes off the session rather than out of the body, the closing
 * has to exist in the archive, and the consent box has to have been ticked
 * — that last one because it is the only basis on which any of this later
 * becomes an email, and a record without it would be worse than no record at
 * all.
 */
export async function POST(request: Request) {
  /* Who recorded this is the answer to "whose client was that?" years from now,
     so it comes off the session rather than out of the form. */
  const identity = await currentIdentity(request);
  if (!identity) return signedOut();
  if (identity.role === "staff") {
    return NextResponse.json(
      { error: "A closing is logged by the agent who was on it." },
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
  const clientName = str(body, "clientName");
  const email = str(body, "email");
  const phone = str(body, "phone");
  const notes = str(body, "notes");
  const side = str(body, "side") as ClosingSide;
  const consent = body.consent === true;

  if (!clientName) {
    return NextResponse.json({ error: "The client needs a name." }, { status: 400 });
  }
  if (!looksLikeEmail(email)) {
    return NextResponse.json(
      { error: "That email address does not look right." },
      { status: 400 },
    );
  }
  if (!SIDES.includes(side)) {
    return NextResponse.json(
      { error: "Say which side we were on." },
      { status: 400 },
    );
  }
  if (!consent) {
    return NextResponse.json(
      {
        error:
          "We can only keep a client's details once they know we will stay in touch.",
      },
      { status: 400 },
    );
  }

  try {
    const record = await recordClient({
      recordedBy: identity.agent_name,
      mlsId,
      clientName,
      email,
      phone,
      side,
      notes,
    });

    return withFreshSession(
      NextResponse.json({
        ok: true,
        client_id: record.client_id,
        address: record.address,
        city: record.city,
        closed_on: record.closed_on,
      }),
      identity,
    );
  } catch (caught) {
    if (caught instanceof ClosingNotFoundError) {
      return NextResponse.json({ error: caught.message }, { status: 400 });
    }
    if (caught instanceof SheetNotConfiguredError) {
      return NextResponse.json({ error: caught.message }, { status: 503 });
    }
    console.error("Recording a client failed:", caught);
    return NextResponse.json(
      { error: "Could not save that. Try again in a minute." },
      { status: 500 },
    );
  }
}
