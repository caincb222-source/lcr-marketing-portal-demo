import { NextResponse } from "next/server";
import {
  CHALLENGE_COOKIE,
  challengeCookie,
  challengeFrom,
  checkCode,
} from "@/lib/auth/codes";
import { identityByEmail } from "@/lib/auth/roster";
import { clearedCookie, sessionCookie } from "@/lib/auth/session";
import { SheetNotConfiguredError } from "@/lib/sheets";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** "Here is the code." */
export async function POST(request: Request) {
  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Could not read that." }, { status: 400 });
  }

  const offered = typeof body.code === "string" ? body.code : "";

  const challenge = challengeFrom(request);
  if (!challenge) {
    return NextResponse.json(
      { error: "Ask for a fresh code — this one has gone." },
      { status: 400 },
    );
  }

  const result = checkCode(challenge, offered);

  if (!result.ok) {
    const response = NextResponse.json(
      {
        error:
          result.reason === "expired"
            ? "That code has expired. Ask for another."
            : result.reason === "locked"
              ? "Too many tries. Ask for a fresh code."
              : "That code is not right.",
      },
      { status: result.reason === "wrong" ? 400 : 410 },
    );
    // A wrong guess costs an attempt; a dead challenge is cleared rather than
    // left on the browser to fail again.
    response.headers.append(
      "Set-Cookie",
      result.challenge
        ? challengeCookie(result.challenge)
        : clearedCookie(CHALLENGE_COOKIE),
    );
    return response;
  }

  try {
    /* Checked again here rather than trusted from the challenge: somebody could
       have been taken off the roster in the ten minutes since they asked. */
    const identity = await identityByEmail(challenge.email);
    if (!identity) {
      const response = NextResponse.json(
        { error: "That account is no longer on the LCR roster." },
        { status: 403 },
      );
      response.headers.append("Set-Cookie", clearedCookie(CHALLENGE_COOKIE));
      return response;
    }

    const response = NextResponse.json({
      ok: true,
      agent_name: identity.agent_name,
      role: identity.role,
    });
    response.headers.append("Set-Cookie", clearedCookie(CHALLENGE_COOKIE));
    response.headers.append("Set-Cookie", sessionCookie(identity.email));
    return response;
  } catch (caught) {
    if (caught instanceof SheetNotConfiguredError) {
      return NextResponse.json({ error: caught.message }, { status: 503 });
    }
    console.error("Sign-in verify failed:", caught);
    return NextResponse.json(
      { error: "Could not finish signing you in. Try again in a minute." },
      { status: 500 },
    );
  }
}
