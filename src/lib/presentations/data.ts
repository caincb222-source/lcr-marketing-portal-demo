import "server-only";
import { HEADERS, TABS } from "@/lib/schema";
import { appendRow, ensureTab, readTab, rowsToObjects } from "@/lib/sheets";

/**
 * The listing presentation: the same argument as the pre-listing packet, in a
 * vehicle that can tell you whether it was read.
 *
 * It does NOT compute its own numbers or write its own marketing list. Both
 * come from lib/packets/data.ts, unchanged, because a seller who gets the
 * packet on Tuesday and the link on Wednesday must not find them disagreeing
 * about what LCR sold in their town. One source, two vehicles.
 *
 * The difference that earns this its own build is that a PDF is a snapshot and
 * a page is not. Turn a service off in the Services tab and it stops appearing
 * in the deck the same afternoon — including in a deck that was shared last
 * week and is opened tomorrow.
 */

/** No O, no 0, no I, no 1 — an agent reads this down a phone line. */
const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const CODE_LENGTH = 6;

/** How far back the agent's own list looks. */
const RECENT_DAYS = 120;

export type Presentation = {
  code: string;
  created_at: string;
  created_by: string;
  seller_name: string;
  address: string;
  town: string;
  band_label: string;
  status: string;
  notes: string;
};

export type ViewSummary = {
  count: number;
  firstAt: string | null;
  lastAt: string | null;
};

export function normaliseCode(value: string): string {
  return (value ?? "").trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
}

function randomCode(): string {
  let out = "";
  for (let i = 0; i < CODE_LENGTH; i += 1) {
    out += ALPHABET[Math.floor(Math.random() * ALPHABET.length)];
  }
  return out;
}

function newViewId(): string {
  return `PV-${Date.now().toString(36).toUpperCase()}-${Math.random()
    .toString(36)
    .slice(2, 6)
    .toUpperCase()}`;
}

function daysAgo(iso: string): number {
  const when = Date.parse(iso);
  if (!Number.isFinite(when)) return Number.POSITIVE_INFINITY;
  return (Date.now() - when) / (24 * 60 * 60 * 1000);
}

export async function getPresentations(): Promise<Presentation[]> {
  await ensureTab(TABS.presentations, HEADERS[TABS.presentations]);
  return rowsToObjects(await readTab(TABS.presentations))
    .filter((row) => (row.code ?? "").trim())
    .map((row) => ({
      code: normaliseCode(row.code ?? ""),
      created_at: row.created_at ?? "",
      created_by: (row.created_by ?? "").trim(),
      seller_name: (row.seller_name ?? "").trim(),
      address: (row.address ?? "").trim(),
      town: (row.town ?? "").trim(),
      band_label: (row.band_label ?? "").trim(),
      status: (row.status ?? "").trim() || "live",
      notes: row.notes ?? "",
    }));
}

export async function findPresentation(code: string): Promise<Presentation | null> {
  const target = normaliseCode(code);
  if (!target) return null;
  const all = await getPresentations();
  const found = all.find((entry) => entry.code === target) ?? null;
  return found && found.status === "live" ? found : null;
}

export type NewPresentation = {
  createdBy: string;
  sellerName: string;
  address: string;
  town: string;
  bandLabel: string;
};

export async function createPresentation(
  input: NewPresentation,
): Promise<Presentation> {
  await ensureTab(TABS.presentations, HEADERS[TABS.presentations]);
  const taken = new Set((await getPresentations()).map((entry) => entry.code));

  let code = "";
  for (let attempt = 0; attempt < 12 && !code; attempt += 1) {
    const candidate = randomCode();
    if (!taken.has(candidate)) code = candidate;
  }
  if (!code) throw new Error("Could not find a free link. Try again.");

  const record: Presentation = {
    code,
    created_at: new Date().toISOString(),
    created_by: input.createdBy.trim(),
    seller_name: input.sellerName.trim().slice(0, 120),
    address: input.address.trim().slice(0, 160),
    town: input.town.trim(),
    band_label: input.bandLabel.trim(),
    status: "live",
    notes: "",
  };

  await appendRow(TABS.presentations, [
    record.code,
    record.created_at,
    record.created_by,
    record.seller_name,
    record.address,
    record.town,
    record.band_label,
    record.status,
    record.notes,
  ]);

  return record;
}

async function allViews(): Promise<{ code: string; viewed_at: string }[]> {
  await ensureTab(TABS.presentationViews, HEADERS[TABS.presentationViews]);
  return rowsToObjects(await readTab(TABS.presentationViews))
    .filter((row) => (row.view_id ?? "").trim())
    .map((row) => ({
      code: normaliseCode(row.code ?? ""),
      viewed_at: row.viewed_at ?? "",
    }));
}

export async function recordView(code: string): Promise<void> {
  const target = normaliseCode(code);
  if (!target) return;
  await ensureTab(TABS.presentationViews, HEADERS[TABS.presentationViews]);
  await appendRow(TABS.presentationViews, [
    newViewId(),
    new Date().toISOString(),
    target,
  ]);
}

export function summarise(
  views: { code: string; viewed_at: string }[],
  code: string,
): ViewSummary {
  const mine = views
    .filter((view) => view.code === code)
    .map((view) => view.viewed_at)
    .filter(Boolean)
    .sort();
  return {
    count: mine.length,
    firstAt: mine[0] ?? null,
    lastAt: mine.length ? mine[mine.length - 1] : null,
  };
}

export type PresentationWithViews = Presentation & { views: ViewSummary };

/** Everything this agent has shared recently, newest first, with its reads. */
export async function presentationsBy(
  agentName: string,
  limit = 20,
): Promise<PresentationWithViews[]> {
  const target = (agentName ?? "").trim().toLowerCase();
  if (!target) return [];

  const [all, views] = await Promise.all([getPresentations(), allViews()]);

  return all
    .filter((entry) => entry.created_by.toLowerCase() === target)
    .filter((entry) => daysAgo(entry.created_at) <= RECENT_DAYS)
    .sort((a, b) => (a.created_at < b.created_at ? 1 : -1))
    .slice(0, limit)
    .map((entry) => ({ ...entry, views: summarise(views, entry.code) }));
}
