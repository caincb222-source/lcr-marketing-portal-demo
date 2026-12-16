import { NextResponse } from "next/server";
import { CHALLENGE_COOKIE } from "@/lib/auth/codes";
import { SESSION_COOKIE, clearedCookie } from "@/lib/auth/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Sign out.
 *
 * The cookie is the session, so clearing it is the whole of it — there is
 * nothing server-side to revoke. That is worth knowing on a shared office
 * computer: signing out ends it on that browser, and does not end it anywhere
 * else the same agent is signed in.
 */
export async function POST() {
  const response = NextResponse.json({ ok: true });
  response.headers.append("Set-Cookie", clearedCookie(SESSION_COOKIE));
  response.headers.append("Set-Cookie", clearedCookie(CHALLENGE_COOKIE));
  return response;
}
