import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * The key to the guest list.
 *
 * A sign-in code has to be short enough to read off a card, which means anybody
 * who walked through the house has it. That is fine for signing in and very
 * much not fine for reading back everyone else's name, email and phone number,
 * so the agent's view of an open house needs something the visitors do not
 * have.
 *
 * Same construction as the approval and unsubscribe tokens, with its own
 * purpose prefix so one signed string can never be replayed as another. There
 * is nothing to store: the token is derived from the code, so it is the same
 * every time and an agent can bookmark their desk link.
 */

const PURPOSE = "ohdesk";

export class DeskSecretMissingError extends Error {
  constructor() {
    super("APPROVAL_SECRET is not set");
    this.name = "DeskSecretMissingError";
  }
}

function secret(): string {
  const value = process.env.APPROVAL_SECRET ?? "";
  if (!value) throw new DeskSecretMissingError();
  return value;
}

export function deskToken(code: string): string {
  return createHmac("sha256", secret())
    .update(`${PURPOSE}.${code.trim().toUpperCase()}`)
    .digest("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "")
    .slice(0, 22);
}

/** Constant-time, so the comparison cannot be used to guess the token. */
export function deskTokenValid(code: string, offered: string): boolean {
  const expected = Buffer.from(deskToken(code));
  const given = Buffer.from((offered ?? "").trim());
  if (expected.length !== given.length) return false;
  return timingSafeEqual(expected, given);
}
