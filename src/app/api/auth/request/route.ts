import { NextResponse } from "next/server";
import {
  CODE_TTL_MINUTES,
  RESEND_AFTER_SECONDS,
  challengeCookie,
  challengeFrom,
  maskEmail,
  newChallenge,
  newCode,
} from "@/lib/auth/codes";
import { sendSignInCode } from "@/lib/auth/email";
import { identify } from "@/lib/auth/roster";
import { maySendCode, noteCodeSent } from "@/lib/auth/throttle";
import { SheetNotConfiguredError } from "@/lib/sheets";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * "Send me a code."
 *
 * The one rule that makes this worth building: the code goes to the address on
 * the roster, never to an address anybody typed. Somebody can ask for a code as
 * any agent they like — the roster is not a secret from the people on it — and
 * the only thing that happens is that the real agent gets an email they did not
 * expect and ignores it.
 */
export async function POST(request: Request) {
  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Could not read that." }, { status: 400 });
  }

  /* A roster name from the typeahead, or a typed address. The second is for
     the handful of people who run this and are not on the roster at all. */
  const who =
    typeof body.who === "string"
      ? body.who.trim()
      : typeof body.name === "string"
        ? body.name.trim()
        : "";
  if (!who) {
    return NextResponse.json(
      { error: "Start with your name, or the email address we have for you." },
      { status: 400 },
    );
  }
  const byEmail = who.includes("@");

  // One browser, one code every RESEND_AFTER_SECONDS. Stops a double-tap on a
  // phone sending two emails and making the first code look broken.
  const existing = challengeFrom(request);
  if (existing && Date.now() - existing.issuedAt < RESEND_AFTER_SECONDS * 1000) {
    return NextResponse.json({
      ok: true,
      resent: false,
      sent_to: maskEmail(existing.email),
      expires_in_minutes: CODE_TTL_MINUTES,
      note: "A code is already on its way. Give it a moment before asking again.",
    });
  }

  try {
    const identity = await identify(who);
    if (!identity) {
      /* Answered plainly in both cases. Being coy about a typed address would
         buy almost nothing — every agent name is already on the typeahead this
         page uses — and would cost somebody a code screen that never receives
         a code, which is a genuinely confusing place to be left. */
      return NextResponse.json(
        {
          error: byEmail
            ? "We do not have that address. Pick your name from the list instead, or ask the marketing desk."
            : "That name is not on the LCR roster.",
        },
        { status: 400 },
      );
    }
    if (!identity.email) {
      return NextResponse.json(
        {
          error:
            "There is no email address on your roster row, so we cannot send you a code. Tell the marketing desk and they will add it.",
        },
        { status: 409 },
      );
    }

    const allowance = await maySendCode(identity.email);
    if (!allowance.ok) {
      return NextResponse.json(
        {
          error:
            allowance.reason === "address_limit"
              ? "That is a lot of codes for one day. Try again tomorrow, or ask the marketing desk."
              : "We have sent as many sign-in codes as we can today. Ask the marketing desk and they can get you in.",
        },
        { status: 429 },
      );
    }

    const code = newCode();
    const sent = await sendSignInCode(identity.email, identity.agent_name, code);
    if (!sent.ok) {
      console.error("Sign-in code send failed:", sent.reason);
      return NextResponse.json(
        { error: "We could not send that code. Tell the marketing desk." },
        { status: 502 },
      );
    }
    noteCodeSent(identity.email);

    const response = NextResponse.json({
      ok: true,
      resent: true,
      sent_to: maskEmail(identity.email),
      expires_in_minutes: CODE_TTL_MINUTES,
    });
    response.headers.append(
      "Set-Cookie",
      challengeCookie(newChallenge(identity.email, code)),
    );
    return response;
  } catch (caught) {
    if (caught instanceof SheetNotConfiguredError) {
      return NextResponse.json({ error: caught.message }, { status: 503 });
    }
    console.error("Sign-in request failed:", caught);
    return NextResponse.json(
      { error: "Could not do that right now. Try again in a minute." },
      { status: 500 },
    );
  }
}
