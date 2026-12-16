import "server-only";
import { HEADERS, TABS } from "@/lib/schema";
import { appendRow, ensureTab, readTab, rowsToObjects } from "@/lib/sheets";

/**
 * Who the closing was for.
 *
 * The archive has always known the house, the price and which of our agents was
 * on it. It has never known the people, because nothing in the MLS feed carries
 * them. So this is the one part of the system a human has to type, and the whole
 * design follows from that: it has to be quick, it has to be obvious what is
 * still missing, and it must never silently overwrite what somebody already
 * entered.
 *
 * Nothing here is backfilled. It starts the day the form goes live and fills
 * forward. Older closings can be added later if that ever becomes worth doing.
 */

/** How far back the picker looks. Long enough to catch a late entry, short
 *  enough that the list stays readable. */
const RECENT_DAYS = 240;

export type ClosingSide = "seller" | "buyer" | "both";

export type ClientRecord = {
  client_id: string;
  recorded_at: string;
  recorded_by: string;
  mls_id: string;
  address: string;
  city: string;
  closed_on: string;
  client_name: string;
  email: string;
  phone: string;
  lcr_side: string;
  consent: string;
  notes: string;
};

export type ClosingOption = {
  mls_id: string;
  address: string;
  city: string;
  closed_on: string;
  sold_price: string;
  /** How many client records already exist against this closing. */
  recorded: number;
};

export function normaliseEmail(value: string): string {
  return (value ?? "").trim().toLowerCase();
}

/** Deliberately loose. The job is to catch a typo, not to police RFC 5322. */
export function looksLikeEmail(value: string): boolean {
  const trimmed = normaliseEmail(value);
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(trimmed);
}

export async function getClients(): Promise<ClientRecord[]> {
  await ensureTab(TABS.clients, HEADERS[TABS.clients]);
  const rows = rowsToObjects(await readTab(TABS.clients));
  return rows
    .filter((row) => (row.client_id ?? "").trim())
    .map((row) => ({
      client_id: row.client_id ?? "",
      recorded_at: row.recorded_at ?? "",
      recorded_by: row.recorded_by ?? "",
      mls_id: (row.mls_id ?? "").trim(),
      address: row.address ?? "",
      city: row.city ?? "",
      closed_on: row.closed_on ?? "",
      client_name: row.client_name ?? "",
      email: normaliseEmail(row.email ?? ""),
      phone: row.phone ?? "",
      lcr_side: row.lcr_side ?? "",
      consent: row.consent ?? "",
      notes: row.notes ?? "",
    }));
}

function daysAgo(iso: string): number {
  const when = Date.parse(iso);
  if (!Number.isFinite(when)) return Number.POSITIVE_INFINITY;
  return (Date.now() - when) / (24 * 60 * 60 * 1000);
}

/**
 * Closings an agent might still need to record against.
 *
 * With no query it returns only the ones nobody has recorded yet, newest first:
 * that is the "what is still outstanding" list, and it is what an agent sees
 * when the field is empty.
 *
 * With a query it searches everything recent, recorded or not, because one
 * closing legitimately needs two records when we represented both sides — the
 * seller and the buyer are two different people. Hiding an already-recorded
 * closing would make the second one impossible to enter.
 */
export async function openClosings(
  query: string,
  limit = 10,
): Promise<ClosingOption[]> {
  await ensureTab(TABS.soldArchive, HEADERS[TABS.soldArchive]);
  const [sold, clients] = await Promise.all([
    rowsToObjects(await readTab(TABS.soldArchive)),
    getClients(),
  ]);

  const counts = new Map<string, number>();
  for (const client of clients) {
    if (!client.mls_id) continue;
    counts.set(client.mls_id, (counts.get(client.mls_id) ?? 0) + 1);
  }

  const needle = (query ?? "").trim().toLowerCase();

  const options = sold
    .map((row) => {
      const mls = (row.mls_id ?? "").trim();
      return {
        mls_id: mls,
        address: (row.address ?? "").trim(),
        city: (row.city ?? "").trim(),
        closed_on: (row.sold_date ?? "").trim(),
        sold_price: (row.sold_price ?? "").trim(),
        recorded: counts.get(mls) ?? 0,
      };
    })
    .filter((option) => option.mls_id && option.address)
    .filter((option) => daysAgo(option.closed_on) <= RECENT_DAYS)
    .filter((option) => (needle ? true : option.recorded === 0))
    .filter((option) => {
      if (!needle) return true;
      return `${option.address} ${option.city} ${option.mls_id}`
        .toLowerCase()
        .includes(needle);
    })
    .sort((a, b) => (a.closed_on < b.closed_on ? 1 : -1));

  return options.slice(0, limit);
}

export type NewClient = {
  recordedBy: string;
  mlsId: string;
  clientName: string;
  email: string;
  phone: string;
  side: ClosingSide;
  notes: string;
};

export class ClosingNotFoundError extends Error {
  constructor(mlsId: string) {
    super(`No closing in the archive matches ${mlsId || "(blank)"}`);
    this.name = "ClosingNotFoundError";
  }
}

function newId(): string {
  return `C-${Date.now().toString(36).toUpperCase()}-${Math.random()
    .toString(36)
    .slice(2, 6)
    .toUpperCase()}`;
}

/**
 * Write one client.
 *
 * The address, town and closing date are copied off the archive row here and
 * stored on the record, rather than being looked up whenever the record is
 * read. This record has to make sense years from now, when the archive row may
 * have been re-synced and the agent who typed it may have left.
 */
export async function recordClient(input: NewClient): Promise<ClientRecord> {
  await ensureTab(TABS.soldArchive, HEADERS[TABS.soldArchive]);
  const sold = rowsToObjects(await readTab(TABS.soldArchive));
  const target = input.mlsId.trim();
  const closing = sold.find((row) => (row.mls_id ?? "").trim() === target);
  if (!closing) throw new ClosingNotFoundError(target);

  const record: ClientRecord = {
    client_id: newId(),
    recorded_at: new Date().toISOString(),
    recorded_by: input.recordedBy.trim(),
    mls_id: target,
    address: (closing.address ?? "").trim(),
    city: (closing.city ?? "").trim(),
    closed_on: (closing.sold_date ?? "").trim(),
    client_name: input.clientName.trim(),
    email: normaliseEmail(input.email),
    phone: input.phone.trim(),
    lcr_side: input.side,
    // The agent ticked the box on the form. Recording the fact, not the box.
    consent: "confirmed by agent",
    notes: input.notes.trim().slice(0, 300),
  };

  await ensureTab(TABS.clients, HEADERS[TABS.clients]);
  await appendRow(TABS.clients, [
    record.client_id,
    record.recorded_at,
    record.recorded_by,
    record.mls_id,
    record.address,
    record.city,
    record.closed_on,
    record.client_name,
    record.email,
    record.phone,
    record.lcr_side,
    record.consent,
    record.notes,
  ]);

  return record;
}
