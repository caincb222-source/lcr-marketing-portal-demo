import "server-only";

/**
* Sliding-window limits for the submit route.
*
* Two different things get counted, on purpose:
*
* - **Completed orders** (perIp / perEmail) are recorded only once a request
* actually lands in the sheet. A mistyped name or a forgotten date costs
* nothing, so an agent fumbling the form never gets told "that's a lot of
* orders" without having ordered anything. That was the old behaviour and
* it read as broken.
* - **Raw attempts** (attemptsPerIp) is a much looser ceiling that counts
* every call, valid or not, so a script still can't pound the route for
* free by sending junk bodies.
*
* Caveat, stated plainly: this is in-memory and therefore per-lambda-instance.
* A determined abuser hitting a cold-scaled deployment can get more through
* than the numbers below suggest. That is an accepted trade for v1 -- this is a
* speed bump on an unlisted internal URL, layered on top of the real check
* (the submitted name must match the LCR roster), not a security boundary. If
* the portal ever gets abused, the fix is a shared store (Vercel KV / Upstash)
* behind this same interface, not a rewrite of the callers.
*/

type Window = { limit: number; windowMs: number };

const HOUR = 60 * 60 * 1000;

export const LIMITS = {
  perIp: { limit: 12, windowMs: HOUR },
  perEmail: { limit: 6, windowMs: HOUR },
  attemptsPerIp: { limit: 60, windowMs: HOUR },
} satisfies Record<string, Window>;

const hits = new Map<string, number[]>();

/** Prunes expired stamps and returns the live array held in the map. */
function liveStamps(key: string, windowMs: number): number[] {
  const now = Date.now();
  const recent = (hits.get(key) ?? []).filter(
    (stamp) => now - stamp < windowMs,
      );
  hits.set(key, recent);
  return recent;
}

/** Opportunistic sweep so the map cannot grow without bound. */
function sweep(): void {
  if (hits.size <= 5000) return;
  const now = Date.now();
  for (const [key, stamps] of hits) {
    if (stamps.every((stamp) => now - stamp >= HOUR)) hits.delete(key);
  }
}

function isAtLimit(key: string, { limit, windowMs }: Window): boolean {
  return liveStamps(key, windowMs).length >= limit;
}

function note(key: string, windowMs: number): void {
  liveStamps(key, windowMs).push(Date.now());
  sweep();
}

/** True when this caller has already completed as many orders as we allow. */
export function isOverSubmissionLimit(ip: string, email: string): boolean {
  return (
    isAtLimit(`ip:${ip}`, LIMITS.perIp) ||
    isAtLimit(`email:${email.toLowerCase()}`, LIMITS.perEmail)
    );
}

/** Call this only after a request has really been written to the sheet. */
export function recordSubmission(ip: string, email: string): void {
  note(`ip:${ip}`, LIMITS.perIp.windowMs);
  note(`email:${email.toLowerCase()}`, LIMITS.perEmail.windowMs);
}

/** Counts every call, valid or not, so junk traffic still has a ceiling. */
export function tooManyAttempts(ip: string): boolean {
  const key = `attempt:${ip}`;
  if (isAtLimit(key, LIMITS.attemptsPerIp)) return true;
  note(key, LIMITS.attemptsPerIp.windowMs);
  return false;
}

/** Vercel populates x-forwarded-for; fall back to a constant when local. */
export function clientIp(headers: Headers): string {
  const forwarded = headers.get("x-forwarded-for");
  if (forwarded) return forwarded.split(",")[0].trim();
  return headers.get("x-real-ip") ?? "unknown";
}
