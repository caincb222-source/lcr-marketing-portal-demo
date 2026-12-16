import "server-only";
import { HEADERS, TABS } from "@/lib/schema";
import { appendRow, ensureTab, readTab, rowsToObjects } from "@/lib/sheets";
import { findPublicListing } from "@/lib/data";

/**
 * Open houses, and who walked through them.
 *
 * The reason this exists is not convenience. An open house is the one moment in
 * the week when strangers hand us their name and their email of their own
 * accord, and today that moment is spent on a clipboard or on a form hosted by
 * somebody else's platform. Either way the record of whose lead it is lives
 * somewhere Leslie Cain Realty does not own, and "who did that one belong to?"
 * becomes a matter of memory three months later.
 *
 * So the order of operations is the whole design: the sign-in is written to our
 * own sheet, stamped with the hosting agent and the minute it happened, BEFORE
 * anything else is done with it. Exporting it to Lofty afterwards is a copy.
 * The row is the original.
 */

/**
 * No O, no 0, no I, no 1. A visitor reads this off a card and types it into a
 * phone, and the two minutes an agent spends explaining "that's a letter O" is
 * two minutes not spent talking to them.
 */
const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const CODE_LENGTH = 5;

/** How far back the agent-facing list looks. An open house is a weekend thing. */
const RECENT_DAYS = 45;

/** A busy open house is thirty people. This is a sanity ceiling, not a target. */
export const MAX_VISITS_PER_OPEN_HOUSE = 400;

/**
 * How long a sign-in code keeps working.
 *
 * An open house is a two-hour event on a Saturday. Leaving its code live for
 * ever means a code printed on a card in somebody's glovebox can still be used
 * in March, and the visit would be stamped with a date that makes no sense
 * against an event that ended months ago. Expiring on the calendar rather than
 * on a button also means nobody has to remember to close anything, which is the
 * only kind of housekeeping that actually happens.
 */
const SIGN_IN_OPEN_DAYS = 3;

export type OpenHouse = {
  code: string;
  created_at: string;
  created_by: string;
  mls_id: string;
  address: string;
  city: string;
  held_on: string;
  status: string;
  notes: string;
};

export type OpenHouseVisit = {
  visit_id: string;
  signed_in_at: string;
  code: string;
  mls_id: string;
  address: string;
  city: string;
  host_agent: string;
  visitor_name: string;
  email: string;
  phone: string;
  has_agent: string;
  their_agent: string;
  timeframe: string;
  consent: string;
  queued: string;
  notes: string;
};

export function normaliseEmail(value: string): string {
  return (value ?? "").trim().toLowerCase();
}

/** Deliberately loose. The job is to catch a typo, not to police RFC 5322. */
export function looksLikeEmail(value: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(normaliseEmail(value));
}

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

function newVisitId(): string {
  return `V-${Date.now().toString(36).toUpperCase()}-${Math.random()
    .toString(36)
    .slice(2, 6)
    .toUpperCase()}`;
}

function daysAgo(iso: string): number {
  const when = Date.parse(iso);
  if (!Number.isFinite(when)) return Number.POSITIVE_INFINITY;
  return (Date.now() - when) / (24 * 60 * 60 * 1000);
}

export async function getOpenHouses(): Promise<OpenHouse[]> {
  await ensureTab(TABS.openHouses, HEADERS[TABS.openHouses]);
  return rowsToObjects(await readTab(TABS.openHouses))
    .filter((row) => (row.code ?? "").trim())
    .map((row) => ({
      code: normaliseCode(row.code ?? ""),
      created_at: row.created_at ?? "",
      created_by: row.created_by ?? "",
      mls_id: (row.mls_id ?? "").trim(),
      address: row.address ?? "",
      city: row.city ?? "",
      held_on: row.held_on ?? "",
      status: (row.status ?? "").trim() || "open",
      notes: row.notes ?? "",
    }));
}

export async function findOpenHouse(code: string): Promise<OpenHouse | null> {
  const target = normaliseCode(code);
  if (!target) return null;
  const all = await getOpenHouses();
  return all.find((house) => house.code === target) ?? null;
}

/** Every open house this agent has run recently, newest first. */
export async function openHousesBy(
  agentName: string,
  limit = 12,
): Promise<OpenHouse[]> {
  const target = (agentName ?? "").trim().toLowerCase();
  if (!target) return [];
  const all = await getOpenHouses();
  return all
    .filter((house) => house.created_by.trim().toLowerCase() === target)
    .filter((house) => daysAgo(house.created_at) <= RECENT_DAYS)
    .sort((a, b) => (a.created_at < b.created_at ? 1 : -1))
    .slice(0, limit);
}

/** Whether this code will still accept a sign-in. */
export function isSignInOpen(house: OpenHouse): boolean {
  return house.status === "open" && daysAgo(house.created_at) <= SIGN_IN_OPEN_DAYS;
}

export class ListingNotOursError extends Error {
  constructor(mlsId: string) {
    super(
      `${mlsId || "That listing"} is not one of ours. An open house here has to be for a Leslie Cain Realty listing.`,
    );
    this.name = "ListingNotOursError";
  }
}

export type NewOpenHouse = {
  createdBy: string;
  mlsId: string;
  /** The date it is being held, as the agent typed it. Free text is fine. */
  heldOn: string;
  notes: string;
};

/**
 * Open a sign-in for one of our listings.
 *
 * The listing has to be live in our own feed. That is not a technical
 * limitation — an open house sign-in page shows the property and then emails
 * people about it, which makes it an advertisement under 22 TAC 535.155, and
 * advertising another brokerage's listing is not ours to do.
 */
export async function createOpenHouse(input: NewOpenHouse): Promise<OpenHouse> {
  const found = await findPublicListing(input.mlsId.trim());
  if (!found || found.source !== "active") {
    throw new ListingNotOursError(input.mlsId.trim());
  }
  const listing = found.record;

  await ensureTab(TABS.openHouses, HEADERS[TABS.openHouses]);
  const taken = new Set((await getOpenHouses()).map((house) => house.code));

  let code = "";
  for (let attempt = 0; attempt < 12 && !code; attempt += 1) {
    const candidate = randomCode();
    if (!taken.has(candidate)) code = candidate;
  }
  // Thirty-three million combinations and a few dozen open houses a year, so
  // this cannot realistically happen; it throws rather than looping forever.
  if (!code) throw new Error("Could not find a free sign-in code. Try again.");

  const house: OpenHouse = {
    code,
    created_at: new Date().toISOString(),
    created_by: input.createdBy.trim(),
    mls_id: (listing.mls_id ?? "").trim(),
    address: (listing.address ?? "").trim(),
    city: (listing.city ?? "").trim(),
    held_on: input.heldOn.trim().slice(0, 60),
    status: "open",
    notes: input.notes.trim().slice(0, 300),
  };

  await appendRow(TABS.openHouses, [
    house.code,
    house.created_at,
    house.created_by,
    house.mls_id,
    house.address,
    house.city,
    house.held_on,
    house.status,
    house.notes,
  ]);

  return house;
}

export async function getVisits(): Promise<OpenHouseVisit[]> {
  await ensureTab(TABS.openHouseVisits, HEADERS[TABS.openHouseVisits]);
  return rowsToObjects(await readTab(TABS.openHouseVisits))
    .filter((row) => (row.visit_id ?? "").trim())
    .map((row) => ({
      visit_id: row.visit_id ?? "",
      signed_in_at: row.signed_in_at ?? "",
      code: normaliseCode(row.code ?? ""),
      mls_id: (row.mls_id ?? "").trim(),
      address: row.address ?? "",
      city: row.city ?? "",
      host_agent: row.host_agent ?? "",
      visitor_name: row.visitor_name ?? "",
      email: normaliseEmail(row.email ?? ""),
      phone: row.phone ?? "",
      has_agent: row.has_agent ?? "",
      their_agent: row.their_agent ?? "",
      timeframe: row.timeframe ?? "",
      consent: row.consent ?? "",
      queued: row.queued ?? "",
      notes: row.notes ?? "",
    }));
}

export async function visitsFor(code: string): Promise<OpenHouseVisit[]> {
  const target = normaliseCode(code);
  if (!target) return [];
  return (await getVisits())
    .filter((visit) => visit.code === target)
    .sort((a, b) => (a.signed_in_at < b.signed_in_at ? 1 : -1));
}

export type NewVisit = {
  house: OpenHouse;
  visitorName: string;
  email: string;
  phone: string;
  hasAgent: boolean;
  theirAgent: string;
  timeframe: string;
  consent: boolean;
  /**
   * What we decided to do about mail, in words, decided before the row is
   * written. The SendQueue rows are the record of what was actually queued;
   * this is the record of what we chose and why, which is the part that has to
   * still make sense to a person reading the sheet a year from now.
   */
  queuedNote: string;
  notes: string;
};

export class AlreadySignedInError extends Error {
  constructor() {
    super("You are already signed in — thank you.");
    this.name = "AlreadySignedInError";
  }
}

export class OpenHouseFullError extends Error {
  constructor() {
    super("This sign-in has reached its limit. Please see the agent.");
    this.name = "OpenHouseFullError";
  }
}

/**
 * Write the sign-in.
 *
 * A second sign-in from the same address at the same open house is refused
 * rather than appended: people tap submit twice on a phone, and a duplicate row
 * would become a duplicate email.
 */
export async function recordVisit(input: NewVisit): Promise<OpenHouseVisit> {
  const existing = await visitsFor(input.house.code);
  if (existing.length >= MAX_VISITS_PER_OPEN_HOUSE) throw new OpenHouseFullError();

  const email = normaliseEmail(input.email);
  if (existing.some((visit) => visit.email === email)) {
    throw new AlreadySignedInError();
  }

  const visit: OpenHouseVisit = {
    visit_id: newVisitId(),
    signed_in_at: new Date().toISOString(),
    code: input.house.code,
    mls_id: input.house.mls_id,
    address: input.house.address,
    city: input.house.city,
    host_agent: input.house.created_by,
    visitor_name: input.visitorName.trim().slice(0, 120),
    email,
    phone: input.phone.trim().slice(0, 40),
    has_agent: input.hasAgent ? "yes" : "no",
    their_agent: input.hasAgent ? input.theirAgent.trim().slice(0, 120) : "",
    timeframe: input.timeframe.trim().slice(0, 60),
    // What they actually ticked, recorded as a fact rather than as a flag.
    consent: input.consent ? "opted in at sign-in" : "",
    queued: input.queuedNote,
    notes: input.notes.trim().slice(0, 300),
  };

  await appendRow(TABS.openHouseVisits, [
    visit.visit_id,
    visit.signed_in_at,
    visit.code,
    visit.mls_id,
    visit.address,
    visit.city,
    visit.host_agent,
    visit.visitor_name,
    visit.email,
    visit.phone,
    visit.has_agent,
    visit.their_agent,
    visit.timeframe,
    visit.consent,
    visit.queued,
    visit.notes,
  ]);

  return visit;
}
