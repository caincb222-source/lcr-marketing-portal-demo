import "server-only";
import { HEADERS, TABS } from "@/lib/schema";
import { appendRow, ensureTab, readTab, rowsToObjects } from "@/lib/sheets";

/**
 * The opt-out ledger.
 *
 * It lives in the sheet rather than in Resend on purpose. Resend keeps 30 days
 * of history; an opt-out has to be provable for as long as the person could
 * plausibly complain, which is years. A suppression list you cannot produce on
 * demand is not a suppression list.
 *
 * Opt-outs are brokerage-wide. A seller who asks Leslie Cain Realty to stop
 * writing to them is not asking one of 47 agents to stop, and making them say
 * it 47 times is not honouring the request.
 */

export type SuppressionReason =
  | "unsubscribed"
  | "complained"
  | "bounced"
  | "manual";

export type Suppression = {
  email: string;
  scope: string;
  reason: string;
  source: string;
  created_at: string;
  note: string;
};

export function normaliseEmail(value: string): string {
  return (value ?? "").trim().toLowerCase();
}

/**
 * Per-instance cache. Short on purpose: the cost of a stale miss is one extra
 * email to someone who just opted out, and the cost of no cache is a full tab
 * read on every send. Any write clears it.
 */
const CACHE_MS = 30_000;
let cache: { at: number; set: Set<string> } | null = null;

export function clearSuppressionCache(): void {
  cache = null;
}

async function loadRows(): Promise<Record<string, string>[]> {
  await ensureTab(TABS.suppressions, HEADERS[TABS.suppressions]);
  return rowsToObjects(await readTab(TABS.suppressions));
}

export async function suppressedAddresses(): Promise<Set<string>> {
  const now = Date.now();
  if (cache && now - cache.at < CACHE_MS) return cache.set;

  const set = new Set<string>();
  for (const row of await loadRows()) {
    const email = normaliseEmail(row.email ?? "");
    if (email) set.add(email);
  }
  cache = { at: now, set };
  return set;
}

export async function isSuppressed(email: string): Promise<boolean> {
  const target = normaliseEmail(email);
  if (!target) return true; // A blank address is not deliverable. Treat it as a stop.
  return (await suppressedAddresses()).has(target);
}

/**
 * Add an address. Returns false when it was already there, so a double-click on
 * an unsubscribe link does not write a second row — but still reports success
 * to the person, because from their side nothing is different.
 */
export async function suppress(entry: {
  email: string;
  reason: SuppressionReason;
  source: string;
  note?: string;
}): Promise<boolean> {
  const email = normaliseEmail(entry.email);
  if (!email) return false;

  clearSuppressionCache();
  if ((await suppressedAddresses()).has(email)) return false;

  await appendRow(TABS.suppressions, [
    email,
    "brokerage",
    entry.reason,
    entry.source,
    new Date().toISOString(),
    (entry.note ?? "").slice(0, 300),
  ]);
  clearSuppressionCache();
  return true;
}

export async function listSuppressions(): Promise<Suppression[]> {
  return (await loadRows()).map((row) => ({
    email: normaliseEmail(row.email ?? ""),
    scope: row.scope ?? "brokerage",
    reason: row.reason ?? "",
    source: row.source ?? "",
    created_at: row.created_at ?? "",
    note: row.note ?? "",
  }));
}
