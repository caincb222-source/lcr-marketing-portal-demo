import "server-only";
import { getClients, type ClientRecord } from "@/lib/clients/data";
import { findAgent } from "@/lib/data";
import { routeCity, type OfficeDetail } from "@/lib/offices";
import { decidedReferences } from "@/lib/mail/queue";

/**
 * Who is due to hear from us, and why.
 *
 * Two follow-ups, both reading the Clients tab, both queued rather than sent
 * directly so the daily ceiling and the suppression list apply exactly as they
 * do to everything else.
 *
 * The windows below are the important part, and they exist for one reason: the
 * day this is switched on, it must not empty a year of history into somebody's
 * inbox. A review request is only ever queued inside a narrow window after the
 * closing — miss it and it is missed, which is the correct outcome, because a
 * review request about a house somebody bought eight months ago is worse than
 * silence.
 */

/** Ask once the dust has settled, not on closing day. */
const REVIEW_AFTER_DAYS = 14;

/**
 * And never after this. This is the backstop that makes switching the feature
 * on safe: everything already older than 45 days is past asking about.
 */
const REVIEW_BEFORE_DAYS = 45;

/** A cron can miss a day. An anniversary should survive that; a month late should not. */
const ANNIVERSARY_GRACE_DAYS = 6;

export type FollowUpKind = "review" | "anniversary";

export type FollowUp = {
  kind: FollowUpKind;
  reference: string;
  client: ClientRecord;
  office: OfficeDetail;
  /** The agent's own address, so a reply reaches a person rather than the desk. */
  replyTo: string;
  subject: string;
  /** Years since closing. Only meaningful for an anniversary. */
  years: number;
};

export type Skipped = {
  client_id: string;
  client_name: string;
  city: string;
  reason: string;
};

export type FollowUpScan = {
  due: FollowUp[];
  skipped: Skipped[];
  clientsConsidered: number;
};

function startOfDay(value: Date): number {
  return Date.UTC(value.getUTCFullYear(), value.getUTCMonth(), value.getUTCDate());
}

function daysBetween(from: string, now: Date): number | null {
  const parsed = Date.parse(from);
  if (!Number.isFinite(parsed)) return null;
  const then = new Date(parsed);
  return (startOfDay(now) - startOfDay(then)) / (24 * 60 * 60 * 1000);
}

/**
 * How many days past the closing anniversary we are, this year.
 *
 * Returns null when the closing date is unreadable, and a negative number when
 * the anniversary has not come round yet.
 */
function daysPastAnniversary(closedOn: string, now: Date): number | null {
  const parsed = Date.parse(closedOn);
  if (!Number.isFinite(parsed)) return null;
  const closed = new Date(parsed);

  const anniversary = Date.UTC(
    now.getUTCFullYear(),
    closed.getUTCMonth(),
    closed.getUTCDate(),
  );
  return (startOfDay(now) - anniversary) / (24 * 60 * 60 * 1000);
}

function firstName(clientName: string): string {
  const trimmed = (clientName ?? "").trim();
  if (!trimmed) return "there";
  return trimmed;
}

export async function scanFollowUps(now: Date = new Date()): Promise<FollowUpScan> {
  const [clients, decided] = await Promise.all([
    getClients(),
    decidedReferences(),
  ]);

  const due: FollowUp[] = [];
  const skipped: Skipped[] = [];

  // The roster is read once and shared; every client on a given day is very
  // likely to belong to one of a handful of agents.
  const agentEmails = new Map<string, string>();

  for (const client of clients) {
    const note = (reason: string) =>
      skipped.push({
        client_id: client.client_id,
        client_name: client.client_name,
        city: client.city,
        reason,
      });

    if (!client.email) {
      note("no email on the record");
      continue;
    }

    const routing = routeCity(client.city);
    if (!routing.ok) {
      note(
        routing.reason === "out_of_market"
          ? `${client.city} is outside East Texas — neither profile should contact them`
          : `${client.city || "(no town)"} is not in the office routing table, so we cannot tell which office to point them at`,
      );
      continue;
    }
    const office = routing.office;

    if (!agentEmails.has(client.recorded_by)) {
      const agent = await findAgent(client.recorded_by);
      agentEmails.set(client.recorded_by, agent?.email ?? "");
    }
    const replyTo = agentEmails.get(client.recorded_by) ?? "";

    // ---- review request -------------------------------------------------
    const age = daysBetween(client.closed_on, now);
    const reviewRef = `client:${client.client_id}:review`;

    if (age === null) {
      note("closing date on the record is unreadable");
    } else if (
      !decided.has(reviewRef) &&
      age >= REVIEW_AFTER_DAYS &&
      age <= REVIEW_BEFORE_DAYS
    ) {
      due.push({
        kind: "review",
        reference: reviewRef,
        client,
        office,
        replyTo,
        subject: `A quick favour, ${firstName(client.client_name)}`,
        years: 0,
      });
    }

    // ---- anniversary ----------------------------------------------------
    const past = daysPastAnniversary(client.closed_on, now);
    if (past !== null && age !== null && age >= 365) {
      const years = Math.max(1, Math.round(age / 365));
      const annivRef = `client:${client.client_id}:anniv:${now.getUTCFullYear()}`;

      if (
        !decided.has(annivRef) &&
        past >= 0 &&
        past <= ANNIVERSARY_GRACE_DAYS
      ) {
        due.push({
          kind: "anniversary",
          reference: annivRef,
          client,
          office,
          replyTo,
          subject:
            years === 1
              ? `One year at ${client.address}`
              : `${years} years at ${client.address}`,
          years,
        });
      }
    }
  }

  return { due, skipped, clientsConsidered: clients.length };
}
