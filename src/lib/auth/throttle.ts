import "server-only";
import { HEADERS, TABS } from "@/lib/schema";
import { ensureTab, readTab, rowsToObjects } from "@/lib/sheets";
import { utcDay } from "@/lib/mail/log";

/**
 * Sign-in codes are the one kind of mail a stranger can make us send.
 *
 * Everything else in this system is triggered by an agent submitting a form or
 * by a cron. A code request only needs a name off a typeahead, so without a
 * ceiling somebody could burn the whole Resend allowance in an afternoon and
 * the first casualty would be the proofs waiting for Bob's approval.
 *
 * Two ceilings, and the choice between them is deliberate. The per-day total is
 * set below the operational reserve so that a flood exhausts sign-in codes and
 * stops, leaving proofs and finished flyers still able to send. Losing sign-ins
 * for the rest of a day is recoverable and visible; losing the delivery of work
 * an agent already paid attention to is neither.
 */

export const CODE_TEMPLATE = "signin_code";

/** Per address. Enough for a bad morning, not enough to be a weapon. */
export function perAddressLimit(): number {
  const raw = Number(process.env.SIGNIN_CODES_PER_ADDRESS ?? "");
  return Number.isFinite(raw) && raw > 0 ? raw : 8;
}

/** Across everybody. Comfortably above a 46-agent rollout day. */
export function dailyLimit(): number {
  const raw = Number(process.env.SIGNIN_CODES_PER_DAY ?? "");
  return Number.isFinite(raw) && raw > 0 ? raw : 60;
}

const CACHE_MS = 30_000;
let cache: { at: number; day: string; total: number; byAddress: Map<string, number> } | null =
  null;

export function clearCodeCountCache(): void {
  cache = null;
}

async function counts(): Promise<{ total: number; byAddress: Map<string, number> }> {
  const day = utcDay();
  const now = Date.now();
  if (cache && cache.day === day && now - cache.at < CACHE_MS) {
    return { total: cache.total, byAddress: cache.byAddress };
  }

  await ensureTab(TABS.sendLog, HEADERS[TABS.sendLog]);
  const rows = rowsToObjects(await readTab(TABS.sendLog));

  const byAddress = new Map<string, number>();
  let total = 0;
  for (const row of rows) {
    if (row.template !== CODE_TEMPLATE) continue;
    if (!(row.sent_at ?? "").startsWith(day)) continue;
    /* Refusals are logged too, and they count. A request we declined still
       cost us the read, and counting only successes would let a loop that
       always fails run for ever. */
    total += 1;
    const to = (row.to ?? "").trim().toLowerCase();
    byAddress.set(to, (byAddress.get(to) ?? 0) + 1);
  }

  cache = { at: now, day, total, byAddress };
  return { total, byAddress };
}

export type CodeAllowance =
  | { ok: true }
  | { ok: false; reason: "address_limit" | "daily_limit" };

export async function maySendCode(email: string): Promise<CodeAllowance> {
  const { total, byAddress } = await counts();
  const to = (email ?? "").trim().toLowerCase();

  if ((byAddress.get(to) ?? 0) >= perAddressLimit()) {
    return { ok: false, reason: "address_limit" };
  }
  if (total >= dailyLimit()) {
    return { ok: false, reason: "daily_limit" };
  }
  return { ok: true };
}

/** Called after a send so the next request sees it without waiting for the cache. */
export function noteCodeSent(email: string): void {
  if (!cache) return;
  const to = (email ?? "").trim().toLowerCase();
  cache.total += 1;
  cache.byAddress.set(to, (cache.byAddress.get(to) ?? 0) + 1);
}
