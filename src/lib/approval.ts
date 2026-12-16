import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * Signed one-click approve/reject links for the review email.
 *
 * The link is the only thing standing between a rendered flyer and an agent's
 * inbox, so the token binds all three facts that matter — which request, which
 * action, and how long it stays valid — under one HMAC. Changing any of them
 * invalidates the signature.
 *
 * Single use is enforced separately, by requiring the row to still be
 * `awaiting_approval` when the link is opened. A token can't be replayed to
 * re-send a flyer that already went out, and a forwarded email can't approve
 * something twice.
 */

export type ApprovalAction = "approve" | "reject";

const DEFAULT_TTL_HOURS = 14 * 24;

export class ApprovalSecretMissingError extends Error {
  constructor() {
    super("APPROVAL_SECRET is not set");
    this.name = "ApprovalSecretMissingError";
  }
}

function secret(): string {
  const value = process.env.APPROVAL_SECRET ?? "";
  if (!value) throw new ApprovalSecretMissingError();
  return value;
}

function base64url(input: Buffer | string): string {
  return Buffer.from(input)
    .toString("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}

function sign(payload: string): string {
  return base64url(createHmac("sha256", secret()).update(payload).digest());
}

/** `<request_id>.<action>.<expiry-ms>.<signature>` */
export function createApprovalToken(
  requestId: string,
  action: ApprovalAction,
  ttlHours: number = DEFAULT_TTL_HOURS,
): string {
  const expiry = Date.now() + ttlHours * 60 * 60 * 1000;
  const payload = `${requestId}.${action}.${expiry}`;
  return `${payload}.${sign(payload)}`;
}

export type VerifiedToken =
  | { ok: true; requestId: string; action: ApprovalAction }
  | { ok: false; reason: "malformed" | "bad_signature" | "expired" };

export function verifyApprovalToken(token: string): VerifiedToken {
  const parts = (token ?? "").split(".");
  if (parts.length !== 4) return { ok: false, reason: "malformed" };

  const [requestId, action, expiryRaw, signature] = parts;
  if (action !== "approve" && action !== "reject") {
    return { ok: false, reason: "malformed" };
  }

  const expiry = Number(expiryRaw);
  if (!Number.isFinite(expiry)) return { ok: false, reason: "malformed" };

  const expected = sign(`${requestId}.${action}.${expiryRaw}`);
  const a = Buffer.from(signature);
  const b = Buffer.from(expected);
  // Compare before checking expiry so a forged token can't be distinguished
  // from an expired one by timing.
  if (a.length !== b.length || !timingSafeEqual(a, b)) {
    return { ok: false, reason: "bad_signature" };
  }

  if (Date.now() > expiry) return { ok: false, reason: "expired" };

  return { ok: true, requestId, action };
}
