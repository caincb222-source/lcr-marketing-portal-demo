import "server-only";
import { HEADERS, TABS } from "@/lib/schema";
import { appendRow, ensureTab, readTab, rowsToObjects } from "@/lib/sheets";

/**
 * Every send attempt, including the ones we refused to make.
 *
 * A log of successes only cannot answer the question that actually gets asked,
 * which is "why did this person not hear from us" or, far worse, "why did this
 * person hear from us after they opted out". So suppressed and capped attempts
 * are rows too.
 */

export type SendStatus = "sent" | "suppressed" | "failed" | "capped";

export type SendLogEntry = {
  to: string;
  cls: string;
  template: string;
  subject: string;
  status: SendStatus;
  reason?: string;
  providerId?: string;
  reference?: string;
};

export async function recordSend(entry: SendLogEntry): Promise<void> {
  try {
    await ensureTab(TABS.sendLog, HEADERS[TABS.sendLog]);
    await appendRow(TABS.sendLog, [
      new Date().toISOString(),
      entry.to,
      entry.cls,
      entry.template,
      (entry.subject ?? "").slice(0, 300),
      entry.status,
      (entry.reason ?? "").slice(0, 300),
      entry.providerId ?? "",
      entry.reference ?? "",
    ]);
  } catch (caught) {
    // The log must never be the reason a send fails. A missing row is bad; a
    // proof email that never reached the desk because the logger threw is worse.
    console.error("Send log write failed:", caught);
  }
}

/**
 * Resend's free tier allows 100 messages a day, and that ceiling — not the
 * monthly one — is what a batch actually runs into.
 *
 * The count is derived from the log rather than kept in a counter cell, because
 * a counter can drift out of agreement with the thing it counts and this one
 * cannot. Day boundaries are UTC, matching how the provider reckons them.
 *
 * This reads the whole tab. At roughly a thousand sends a month that is fine
 * for a long time; past about twenty thousand rows it should become a rolling
 * daily total instead.
 */
const COUNT_CACHE_MS = 60_000;
let countCache: { at: number; day: string; sent: number } | null = null;

export function utcDay(when: Date = new Date()): string {
  return when.toISOString().slice(0, 10);
}

export function clearSendCountCache(): void {
  countCache = null;
}

export async function sentToday(): Promise<number> {
  const day = utcDay();
  const now = Date.now();
  if (countCache && countCache.day === day && now - countCache.at < COUNT_CACHE_MS) {
    return countCache.sent;
  }

  await ensureTab(TABS.sendLog, HEADERS[TABS.sendLog]);
  const rows = rowsToObjects(await readTab(TABS.sendLog));
  const sent = rows.filter(
    (row) => row.status === "sent" && (row.sent_at ?? "").startsWith(day),
  ).length;

  countCache = { at: now, day, sent };
  return sent;
}

/** The provider ceiling. Overridable so a paid tier does not need a code change. */
export function dailyCap(): number {
  const raw = Number(process.env.MAIL_DAILY_CAP ?? "");
  return Number.isFinite(raw) && raw > 0 ? raw : 100;
}

/**
 * How much of the day's ceiling relationship mail is allowed to consume.
 *
 * The rest is held back for operational mail — proofs to the desk, a finished
 * flyer going to the agent who asked for it. Those must never fail because an
 * anniversary batch got there first, so they ignore the budget entirely and
 * this reserve is what keeps that promise affordable.
 */
export function relationshipBudget(): number {
  const raw = Number(process.env.MAIL_RELATIONSHIP_BUDGET ?? "");
  if (Number.isFinite(raw) && raw > 0) return Math.min(raw, dailyCap());
  return Math.max(0, dailyCap() - 40);
}

export async function relationshipRoomLeft(): Promise<number> {
  return Math.max(0, relationshipBudget() - (await sentToday()));
}
