import "server-only";
import { randomInt } from "node:crypto";
import {
  base64url,
  fromBase64url,
  readCookie,
  sign,
  signatureMatches,
} from "@/lib/auth/session";

/**
 * The six digits, and the thing that remembers them without storing them.
 *
 * Nothing anywhere holds the code. The browser that asked for it is handed a
 * signed cookie carrying HMAC(code + address + expiry); when the agent types
 * the code back, the same HMAC is recomputed and compared. Two consequences,
 * both wanted:
 *
 *   - There is no table of live codes to leak, expire, or get out of step.
 *   - A code is only usable in the browser that requested it. Somebody who
 *     reads the email cannot use the code anywhere else, which turns the
 *     obvious attack — a forwarded or intercepted email — into nothing.
 *
 * The cost is that you cannot start on your phone and finish on your laptop.
 * Nobody wants to.
 */

const PURPOSE = "login";

export const CHALLENGE_COOKIE = "lcr_login";

/** Long enough to go and find the email, short enough not to linger. */
export const CODE_TTL_MINUTES = 10;

/** Five wrong guesses and the challenge is dead; ask for a new code. */
export const MAX_ATTEMPTS = 5;

/** A new code cannot be demanded more often than this from one browser. */
export const RESEND_AFTER_SECONDS = 45;

export type Challenge = {
  email: string;
  expiresAt: number;
  issuedAt: number;
  attempts: number;
  /** HMAC over the code itself. The only thing that knows what the code was. */
  proof: string;
};

/**
 * Uniform over 000000-999999, from the CSPRNG rather than Math.random.
 *
 * Leading zeros are kept. A code that is sometimes five digits long is a code
 * people mistype.
 */
export function newCode(): string {
  return String(randomInt(0, 1_000_000)).padStart(6, "0");
}

function proofFor(code: string, email: string, expiresAt: number): string {
  return sign(`${PURPOSE}.code.${code}.${email}.${expiresAt}`);
}

/**
 * The mutable half is signed separately from the code proof.
 *
 * Attempt counting has to survive a wrong guess, and re-signing the whole thing
 * would need the correct code — which, by design, the server no longer has. So
 * the proof is fixed at issue time and an outer signature covers the parts that
 * change.
 */
function outerSignature(
  encodedEmail: string,
  expiresAt: number,
  issuedAt: number,
  attempts: number,
  proof: string,
): string {
  return sign(
    `${PURPOSE}.${encodedEmail}.${expiresAt}.${issuedAt}.${attempts}.${proof}`,
  );
}

export function encodeChallenge(challenge: Challenge): string {
  const encoded = base64url(challenge.email);
  const outer = outerSignature(
    encoded,
    challenge.expiresAt,
    challenge.issuedAt,
    challenge.attempts,
    challenge.proof,
  );
  return [
    PURPOSE,
    encoded,
    challenge.expiresAt,
    challenge.issuedAt,
    challenge.attempts,
    challenge.proof,
    outer,
  ].join(".");
}

export function decodeChallenge(token: string): Challenge | null {
  const parts = (token ?? "").split(".");
  if (parts.length !== 7) return null;
  const [purpose, encoded, expiry, issued, attempts, proof, outer] = parts;
  if (purpose !== PURPOSE) return null;

  const expiresAt = Number(expiry);
  const issuedAt = Number(issued);
  const tries = Number(attempts);
  if (![expiresAt, issuedAt, tries].every(Number.isFinite)) return null;

  const expected = outerSignature(encoded, expiresAt, issuedAt, tries, proof);
  if (!signatureMatches(expected, outer)) return null;

  try {
    return {
      email: fromBase64url(encoded).trim().toLowerCase(),
      expiresAt,
      issuedAt,
      attempts: tries,
      proof,
    };
  } catch {
    return null;
  }
}

export function newChallenge(email: string, code: string, now = Date.now()): Challenge {
  const address = email.trim().toLowerCase();
  const expiresAt = now + CODE_TTL_MINUTES * 60 * 1000;
  return {
    email: address,
    expiresAt,
    issuedAt: now,
    attempts: 0,
    proof: proofFor(code, address, expiresAt),
  };
}

export type CheckResult =
  | { ok: true }
  | { ok: false; reason: "expired" | "locked" | "wrong"; challenge?: Challenge };

/**
 * Does this code match the challenge this browser is holding?
 *
 * A wrong answer comes back with an incremented challenge so the caller can
 * re-issue the cookie; a fifth wrong answer comes back without one, which is
 * how the challenge dies.
 */
export function checkCode(
  challenge: Challenge,
  offered: string,
  now = Date.now(),
): CheckResult {
  if (now > challenge.expiresAt) return { ok: false, reason: "expired" };
  if (challenge.attempts >= MAX_ATTEMPTS) return { ok: false, reason: "locked" };

  const typed = (offered ?? "").replace(/\D/g, "");
  const expected = proofFor(typed, challenge.email, challenge.expiresAt);
  if (typed.length === 6 && signatureMatches(expected, challenge.proof)) {
    return { ok: true };
  }

  const attempts = challenge.attempts + 1;
  if (attempts >= MAX_ATTEMPTS) return { ok: false, reason: "locked" };
  return { ok: false, reason: "wrong", challenge: { ...challenge, attempts } };
}

export function challengeFrom(request: Request): Challenge | null {
  const raw = readCookie(request, CHALLENGE_COOKIE);
  if (!raw) return null;
  try {
    return decodeChallenge(raw);
  } catch {
    return null;
  }
}

export function challengeCookie(challenge: Challenge): string {
  const seconds = Math.max(
    1,
    Math.ceil((challenge.expiresAt - Date.now()) / 1000),
  );
  return [
    `${CHALLENGE_COOKIE}=${encodeChallenge(challenge)}`,
    "Path=/",
    "HttpOnly",
    "Secure",
    "SameSite=Lax",
    `Max-Age=${seconds}`,
  ].join("; ");
}

/**
 * Show them which inbox to open without printing the address.
 *
 * Several agents run more than one Gmail account and the useful question is
 * "which one" — but a sign-in page is a page anyone can load, so it shows
 * enough to answer that and no more.
 */
export function maskEmail(email: string): string {
  const [local = "", domain = ""] = (email ?? "").split("@");
  if (!domain) return "";
  const head = local.slice(0, 1);
  const tail = local.length > 1 ? local.slice(-1) : "";
  return `${head}${"•".repeat(Math.max(1, local.length - 2))}${tail}@${domain}`;
}
