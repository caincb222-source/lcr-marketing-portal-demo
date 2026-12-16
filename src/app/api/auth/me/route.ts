import { NextResponse } from "next/server";
import { identityByEmail } from "@/lib/auth/roster";
import { sessionCookie, sessionEmail } from "@/lib/auth/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Who the browser is, as far as the roster is concerned right now.
 *
 * This is also where the ninety days slide: a valid session comes back with a
 * fresh cookie, so anybody who uses the portal keeps their session alive
 * without ever thinking about it, and anybody who stops falls out on schedule.
 */
export async function GET(request: Request) {
  const email = sessionEmail(request);
  if (!email) return NextResponse.json({ signed_in: false });

  try {
    const identity = await identityByEmail(email);
    if (!identity) return NextResponse.json({ signed_in: false });

    const response = NextResponse.json({
      signed_in: true,
      agent_name: identity.agent_name,
      role: identity.role,
    });
    response.headers.append("Set-Cookie", sessionCookie(identity.email));
    return response;
  } catch (caught) {
    // Not knowing must read as "not signed in" rather than as an error, or a
    // wobble in the sheet turns into a portal that looks broken.
    console.error("Reading the session failed:", caught);
    return NextResponse.json({ signed_in: false });
  }
}
