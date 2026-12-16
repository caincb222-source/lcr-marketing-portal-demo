import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * Who is signed in.
 *
 * Same construction as the approval, unsubscribe and open-house-desk tokens,
 * with its own purpose prefix so one signed string can never be replayed as
 * another. There is no session table and nothing to expire out of a store: the
 * cookie is the session, and it is only worth anything because it is signed
 * with APPROVAL_SECRET.
 *
 * Revocation falls out of the roster rather than needing its own machinery.
 * Every gated request looks the signed-in address up in the Agents tab anyway —
 * to get the name and the headshot — so taking somebody off that tab stops
 * their session working on their next click. That matters more here than it
 * would elsewhere: 44 of the 46 addresses on the roster are personal Gmail
 * accounts that Leslie Cain Realty does not control and cannot disable, so the
 * roster row is the only lever there is.
 */

const PURPOSE = "sess";

export const SESSION_COOKIE = "lcr_session";

/**
 * Ninety days, and it slides — every gated request re-issues the cookie, so an
 * agent who uses the portal at all effectively never sees the code screen
 * again, while one who stops using it falls out after a quarter.
 */
export const SESSION_TTL_DAYS = 90;

export class SessionSecretMissingError extends Error {
  constructor() {
    super("APPROVAL_SECRET is not set");
    this.name = "SessionSecretMissingError";
  }
}

function secret(): string {
  const value = process.env.APPROVAL_SECRET ?? "";
  // Portfolio demo signs nothing that matters, so it needs no real secret.
  if (!value && process.env.LCR_DEMO === "1") return "public-portfolio-demo";
  if (!value) throw new SessionSecretMissingError();
  return value;
}

export function base64url(input: string): string {
  return Buffer.from(input, "utf8")
    .toString("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}

export function fromBase64url(value: string): string {
  return Buffer.from(value.replace(/-/g, "+").replace(/_/g, "/"), "base64").toString(
    "utf8",
  );
}

export function sign(payload: string): string {
  return createHmac("sha256", secret())
    .update(payload)
    .digest("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}

/** Constant-time, and length-checked first so it cannot throw on a short input. */
export function signatureMatches(expected: string, offered: string): boolean {
  const a = Buffer.from(expected);
  const b = Buffer.from(offered ?? "");
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

/** `sess.<base64url-email>.<expiry-ms>.<signature>` */
export function createSessionToken(
  email: string,
  ttlDays: number = SESSION_TTL_DAYS,
): string {
  const expiry = Date.now() + ttlDays * 24 * 60 * 60 * 1000;
  const payload = `${PURPOSE}.${base64url(email.trim().toLowerCase())}.${expiry}`;
  return `${payload}.${sign(payload)}`;
}

/**
 * The signature is checked before the expiry, deliberately and consistently
 * with the other token readers here: an expired token and a forged one are
 * different problems, and only one of them is worth telling the holder about.
 */
export function readSessionToken(token: string): string | null {
  const parts = (token ?? "").split(".");
  if (parts.length !== 4) return null;
  const [purpose, encoded, expiry, signature] = parts;
  if (purpose !== PURPOSE) return null;

  if (!signatureMatches(sign(`${purpose}.${encoded}.${expiry}`), signature)) {
    return null;
  }

  const expiresAt = Number(expiry);
  if (!Number.isFinite(expiresAt) || expiresAt < Date.now()) return null;

  try {
    const email = fromBase64url(encoded).trim().toLowerCase();
    return email.includes("@") ? email : null;
  } catch {
    return null;
  }
}

/** Cookies arrive as one header; this is the whole of the parsing we need. */
export function readCookie(request: Request, name: string): string {
  const header = request.headers.get("cookie") ?? "";
  for (const part of header.split(";")) {
    const at = part.indexOf("=");
    if (at < 0) continue;
    if (part.slice(0, at).trim() === name) return part.slice(at + 1).trim();
  }
  return "";
}

function cookie(name: string, value: string, maxAgeSeconds: number): string {
  return [
    `${name}=${value}`,
    "Path=/",
    "HttpOnly",
    "Secure",
    /* Lax rather than Strict: an agent following the link in their code email
       lands on the portal already signed in, which Strict would break. */
    "SameSite=Lax",
    `Max-Age=${maxAgeSeconds}`,
  ].join("; ");
}

export function sessionCookie(email: string): string {
  return cookie(
    SESSION_COOKIE,
    createSessionToken(email),
    SESSION_TTL_DAYS * 24 * 60 * 60,
  );
}

export function clearedCookie(name: string): string {
  return cookie(name, "", 0);
}

/** The signed-in address, or null. Says nothing about whether they still exist. */
export function sessionEmail(request: Request): string | null {
  // Portfolio demo: every visitor is the invented demo agent.
  if (process.env.LCR_DEMO === "1") return "demo.agent@example.com";
  const raw = readCookie(request, SESSION_COOKIE);
  if (!raw) return null;
  try {
    return readSessionToken(raw);
  } catch {
    // A missing secret must read as "not signed in" rather than a 500 on every
    // page, because the gate is the thing that would break first.
    return null;
  }
}
