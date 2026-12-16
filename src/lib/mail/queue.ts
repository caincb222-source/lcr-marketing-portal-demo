import "server-only";
import { HEADERS, TABS } from "@/lib/schema";
import {
  appendRow,
  columnLetter,
  ensureGrid,
  ensureTab,
  readTab,
  writeRange,
} from "@/lib/sheets";

/**
 * The waiting room for relationship mail.
 *
 * Nothing that goes to a past client is sent at the moment it is decided. It is
 * queued, and a cron drains it against whatever room is left in the day. That
 * is the only way a batch of 46 anniversary notes and a busy afternoon of
 * flyer proofs can share one 100-message ceiling without either of them
 * silently losing.
 *
 * `payload` is JSON rather than a rendered body so a template can be fixed
 * after something is queued and before it is sent.
 */

export type QueueStatus = "queued" | "sent" | "failed" | "cancelled";

export type QueueItem = {
  to: string;
  cls: "relationship";
  template: string;
  subject: string;
  payload: Record<string, unknown>;
  /** ISO timestamp. Anything at or before now is due. Defaults to now. */
  sendAfter?: string;
  /**
   * What this message is about: `client:<id>:review`, `client:<id>:anniv:<year>`.
   *
   * The scheduler checks these before it queues anything, which is the only
   * thing standing between a daily cron and sending the same client the same
   * anniversary note every morning for a month.
   */
  reference: string;
};

export type QueuedRow = {
  /** 1-based row number in the sheet, so the drain can write back to it. */
  rowNumber: number;
  queue_id: string;
  created_at: string;
  send_after: string;
  to: string;
  cls: string;
  template: string;
  subject: string;
  payload: Record<string, unknown>;
  status: string;
  attempts: number;
  last_error: string;
  reference: string;
};

const COLUMNS = HEADERS[TABS.sendQueue];

function columnIndex(name: string): number {
  const index = COLUMNS.indexOf(name);
  if (index < 0) throw new Error(`SendQueue has no column "${name}"`);
  return index;
}

function newId(): string {
  return `Q-${Date.now().toString(36).toUpperCase()}-${Math.random()
    .toString(36)
    .slice(2, 7)
    .toUpperCase()}`;
}

export async function enqueue(items: QueueItem[]): Promise<string[]> {
  if (!items.length) return [];
  await ensureTab(TABS.sendQueue, COLUMNS);

  const ids: string[] = [];
  const now = new Date().toISOString();

  for (const item of items) {
    const id = newId();
    ids.push(id);
    await appendRow(TABS.sendQueue, [
      id,
      now,
      item.sendAfter ?? now,
      item.to.trim().toLowerCase(),
      item.cls,
      item.template,
      item.subject.slice(0, 300),
      JSON.stringify(item.payload ?? {}).slice(0, 40000),
      "queued",
      "0",
      "",
      "",
      item.reference,
    ]);
  }

  return ids;
}

/**
 * Everything queued whose time has come, oldest first.
 *
 * Oldest first matters: if the ceiling is reached partway through, the messages
 * that have already waited longest are the ones that went, rather than whatever
 * happened to sort first.
 */
export async function dueMessages(limit: number): Promise<QueuedRow[]> {
  if (limit <= 0) return [];
  await ensureTab(TABS.sendQueue, COLUMNS);

  const rows = await readTab(TABS.sendQueue);
  if (rows.length < 2) return [];

  const now = Date.now();
  const out: QueuedRow[] = [];

  const iId = columnIndex("queue_id");
  const iCreated = columnIndex("created_at");
  const iAfter = columnIndex("send_after");
  const iTo = columnIndex("to");
  const iClass = columnIndex("class");
  const iTemplate = columnIndex("template");
  const iSubject = columnIndex("subject");
  const iPayload = columnIndex("payload");
  const iStatus = columnIndex("status");
  const iAttempts = columnIndex("attempts");
  const iError = columnIndex("last_error");
  const iReference = columnIndex("reference");

  for (let r = 1; r < rows.length; r += 1) {
    const row = rows[r] ?? [];
    if ((row[iStatus] ?? "") !== "queued") continue;

    const after = Date.parse(row[iAfter] ?? "");
    if (Number.isFinite(after) && after > now) continue;

    let payload: Record<string, unknown> = {};
    try {
      payload = JSON.parse(row[iPayload] || "{}") as Record<string, unknown>;
    } catch {
      payload = {};
    }

    out.push({
      rowNumber: r + 1,
      queue_id: row[iId] ?? "",
      created_at: row[iCreated] ?? "",
      send_after: row[iAfter] ?? "",
      to: row[iTo] ?? "",
      cls: row[iClass] ?? "relationship",
      template: row[iTemplate] ?? "",
      subject: row[iSubject] ?? "",
      payload,
      status: row[iStatus] ?? "",
      attempts: Number(row[iAttempts] ?? "0") || 0,
      last_error: row[iError] ?? "",
      reference: row[iReference] ?? "",
    });

    if (out.length >= limit) break;
  }

  return out;
}

/**
 * Every reference the queue has ever seen, whatever became of it.
 *
 * Deliberately not filtered by status. A row that failed permanently, or was
 * cancelled because the person had opted out, still counts as decided — the
 * scheduler must not come back tomorrow and queue it again. Next year's
 * anniversary carries a different reference, so it is unaffected.
 */
export async function decidedReferences(): Promise<Set<string>> {
  await ensureTab(TABS.sendQueue, COLUMNS);
  const rows = await readTab(TABS.sendQueue);
  const iReference = columnIndex("reference");

  const seen = new Set<string>();
  for (let r = 1; r < rows.length; r += 1) {
    const value = (rows[r]?.[iReference] ?? "").trim();
    if (value) seen.add(value);
  }
  return seen;
}

export async function settle(
  rowNumber: number,
  status: QueueStatus,
  attempts: number,
  error = "",
): Promise<void> {
  // Writes status..sent_at only. `reference` sits after sent_at and is never
  // rewritten, which is what makes decidedReferences() trustworthy.
  const first = columnIndex("status");
  const last = columnIndex("sent_at");
  await ensureGrid(TABS.sendQueue, rowNumber, COLUMNS.length);
  await writeRange(
    `${TABS.sendQueue}!${columnLetter(first + 1)}${rowNumber}:${columnLetter(
      last + 1,
    )}${rowNumber}`,
    [
      [
        status,
        String(attempts),
        error.slice(0, 300),
        status === "sent" ? new Date().toISOString() : "",
      ],
    ],
  );
}

/** How many attempts a message gets before it stops being retried. */
export const MAX_ATTEMPTS = 3;
