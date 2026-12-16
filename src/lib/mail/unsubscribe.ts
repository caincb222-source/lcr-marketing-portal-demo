import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * Signed unsubscribe links.
 *
 * Same construction as the approval token, with two deliberate differences.
 *
 * The address is base64url-encoded inside the payload rather than written
 * plainly, because the separator is "." and every email address contains one.
 *
 * The payload carries a purpose prefix, so an approval token can never be
 * replayed as an unsubscribe token or the other way round even though both are
 * signed with APPROVAL_SECRET. One secret to rotate, two things it cannot
 * confuse.
 */

const PURPOSE = "unsub";

/** Ten years. An unsubscribe link in a four-year-old email must still work. */
const DEFAULT_TTL_DAYS = 3650;

export class UnsubscribeSecretMissingError extends Error {
  constructor() {
    super("APPROVAL_SECRET is not set");
    this.name = "UnsubscribeSecretMissingError";
  }
}

function secret(): string {
  const value = process.env.APPROVAL_SECRET ?? "";
  if (!value) throw new UnsubscribeSecretMissingError();
  return value;
}

function base64url(input: Buffer | string): string {
  return Buffer.from(input)
    .toString("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}

function fromBase64url(value: string): string {
  const padded = value.replace(/-/g, "+").replace(/_/g, "/");
  return Buffer.from(padded, "base64").toString("utf8");
}

function sign(payload: string): string {
  return base64url(createHmac("sha256", secret()).update(payload).digest());
}

/** `unsub.<base64url-email>.<expiry-ms>.<signature>` */
export function createUnsubscribeToken(
  email: string,
  ttlDays: number = DEFAULT_TTL_DAYS,
): string {
  const expiry = Date.now() + ttlDays * 24 * 60 * 60 * 1000;
  const payload = `${PURPOSE}.${base64url(email.trim().toLowerCase())}.${expiry}`;
  return `${payload}.${sign(payload)}`;
}

export type VerifiedUnsubscribe =
  | { ok: true; email: string }
  | { ok: false; reason: "malformed" | "bad_signature" | "expired" };

export function verifyUnsubscribeToken(token: string): VerifiedUnsubscribe {
  const parts = (token ?? "").split(".");
  if (parts.length !== 4) return { ok: false, reason: "malformed" };

  const [purpose, encodedEmail, expiryRaw, signature] = parts;
  if (purpose !== PURPOSE) return { ok: false, reason: "malformed" };

  const expiry = Number(expiryRaw);
  if (!Number.isFinite(expiry)) return { ok: false, reason: "malformed" };

  let email = "";
  try {
    email = fromBase64url(encodedEmail);
  } catch {
    return { ok: false, reason: "malformed" };
  }
  if (!email.includes("@")) return { ok: false, reason: "malformed" };

  const expected = sign(`${purpose}.${encodedEmail}.${expiryRaw}`);
  const a = Buffer.from(signature);
  const b = Buffer.from(expected);
  // Compare before checking expiry so a forged token cannot be told apart from
  // an expired one by timing.
  if (a.length !== b.length || !timingSafeEqual(a, b)) {
    return { ok: false, reason: "bad_signature" };
  }

  if (Date.now() > expiry) return { ok: false, reason: "expired" };

  return { ok: true, email };
}
