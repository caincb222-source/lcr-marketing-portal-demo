import "server-only";
import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { identityByEmail, isAdmin, type Identity } from "@/lib/auth/roster";
import { DEMO_EMAIL, isDemoMode } from "@/lib/fixtures";
import {
  SESSION_COOKIE,
  readSessionToken,
  sessionCookie,
  sessionEmail,
} from "@/lib/auth/session";

/**
 * Who is submitting this, according to the cookie rather than the form.
 *
 * This is the whole security change. Before it, every submit route took the
 * agent's name straight out of the POST body and checked it against the roster
 * — which proves the name belongs to *somebody* at LCR, and nothing at all
 * about who is typing. The dropdown was never the weak point; the body was.
 *
 * Returns null when there is no valid session OR when the address on it is no
 * longer on the roster, so removing a departed agent takes effect on their next
 * click without anything else having to happen.
 */
export async function currentIdentity(request: Request): Promise<Identity | null> {
  if (isDemoMode()) return identityByEmail(DEMO_EMAIL);
  const email = sessionEmail(request);
  if (!email) return null;
  try {
    return await identityByEmail(email);
  } catch {
    /* If the roster cannot be read we cannot say who this is, and guessing
       "probably fine" is exactly the wrong direction to fail in. */
    return null;
  }
}

/** The one shape the forms watch for, so they can send somebody to sign in. */
export function signedOut(): NextResponse {
  return NextResponse.json(
    {
      error: "Sign in first — it takes about twenty seconds.",
      code: "signed_out",
    },
    { status: 401 },
  );
}

/**
 * Attach a refreshed session to a successful response.
 *
 * This is what makes the ninety days slide. Forgetting it on a route is not a
 * correctness bug — the session simply stops sliding for that path — which is
 * the right way for an easily-forgotten call to fail.
 */
export function withFreshSession<T extends NextResponse>(
  response: T,
  identity: Identity,
): T {
  response.headers.append("Set-Cookie", sessionCookie(identity.email));
  return response;
}

/**
 * The same question, asked from a page rather than a route handler.
 *
 * A server component has no Request to read, so it goes through next/headers
 * instead. Deliberately a second function rather than a clever shared one: the
 * two call sites have genuinely different shapes, and the version that returns
 * a 401 has no business being reachable from a page.
 */
export async function identityFromCookies(): Promise<Identity | null> {
  if (isDemoMode()) return identityByEmail(DEMO_EMAIL);
  try {
    const jar = await cookies();
    const raw = jar.get(SESSION_COOKIE)?.value ?? "";
    if (!raw) return null;
    const email = readSessionToken(raw);
    if (!email) return null;
    return await identityByEmail(email);
  } catch {
    return null;
  }
}

/** Null unless this is somebody who administers. */
export async function adminFromCookies(): Promise<Identity | null> {
  const identity = await identityFromCookies();
  if (!identity) return null;
  return isAdmin(identity.role) ? identity : null;
}
