import "server-only";
import { HEADERS, TABS } from "@/lib/schema";
import { ensureTab, readTab, rowsToObjects } from "@/lib/sheets";
import { getClients, type ClientRecord } from "@/lib/clients/data";
import {
  getOpenHouses,
  getVisits,
  type OpenHouse,
  type OpenHouseVisit,
} from "@/lib/openhouse/data";
import { dailyCap, relationshipBudget, sentToday } from "@/lib/mail/log";

/**
 * What Bob and Leslie can see that an agent cannot: all of it.
 *
 * The portal has always been able to answer "what did I order" — every agent
 * sees their own work and nobody sees anybody else's. Nobody has ever been able
 * to ask "what is the whole desk waiting on", which is why eleven proofs sat
 * unapproved long enough for me to notice them by accident.
 *
 * Everything here is read-only. Approving still happens where it always has:
 * through the signed link in the email, one click, one request at a time. This
 * page tells you what is waiting; it does not let you wave it through in bulk,
 * because the review gate is the entire reason the pipeline is trustworthy.
 */

/** Long enough to see a slow week, short enough to stay a page rather than a list. */
const RECENT_DAYS = 45;

export type QueuedRequest = {
  request_id: string;
  submitted_at: string;
  service: string;
  agent_name: string;
  listing: string;
  status: string;
  notes: string;
};

export type Overview = {
  awaitingApproval: QueuedRequest[];
  inFlight: QueuedRequest[];
  failed: QueuedRequest[];
  deliveredRecently: number;
  closings: {
    total: number;
    recent: { recorded_at: string; recorded_by: string; client_name: string; address: string }[];
    byAgent: { agent: string; count: number }[];
  };
  openHouses: {
    code: string;
    address: string;
    city: string;
    host: string;
    held_on: string;
    created_at: string;
    visits: number;
    optedIn: number;
  }[];
  mail: { sentToday: number; cap: number; relationshipBudget: number };
};

function daysAgo(iso: string): number {
  const when = Date.parse(iso);
  if (!Number.isFinite(when)) return Number.POSITIVE_INFINITY;
  return (Date.now() - when) / (24 * 60 * 60 * 1000);
}

function toRequest(row: Record<string, string>): QueuedRequest {
  return {
    request_id: (row.request_id ?? "").trim(),
    submitted_at: row.submitted_at ?? "",
    service: (row.service ?? "").trim(),
    agent_name: (row.agent_name ?? "").trim(),
    listing: (row.listing_address ?? "").trim() || (row.listing_mls_id ?? "").trim(),
    status: (row.status ?? "").trim(),
    notes: (row.notes ?? "").trim(),
  };
}

function newestFirst(a: QueuedRequest, b: QueuedRequest): number {
  return a.submitted_at < b.submitted_at ? 1 : -1;
}

/**
 * Everything the page shows, worked out from rows already in hand.
 *
 * Split from the reading so the decisions here — chiefly that an old proof
 * waiting for approval is the most important thing on the page and must never
 * be aged out — can be tested against real inputs rather than trusted.
 */
export function shape(input: {
  requestRows: Record<string, string>[];
  clients: ClientRecord[];
  houses: OpenHouse[];
  visits: OpenHouseVisit[];
  sent: number;
}): Overview {
  const { requestRows, clients, houses, visits, sent } = input;

  const requests = requestRows
    .filter((row) => (row.request_id ?? "").trim())
    .map(toRequest);

  /* Awaiting approval is not filtered by age. A proof that has been waiting
     three months is the single most important thing on this page, and hiding
     it because it is old would be exactly backwards. */
  const awaitingApproval = requests
    .filter((request) => request.status === "awaiting_approval")
    .sort(newestFirst);

  const inFlight = requests
    .filter(
      (request) => request.status === "pending" || request.status === "processing",
    )
    .sort(newestFirst);

  const failed = requests
    .filter((request) => request.status === "failed")
    .filter((request) => daysAgo(request.submitted_at) <= RECENT_DAYS)
    .sort(newestFirst);

  const deliveredRecently = requests.filter(
    (request) =>
      request.status === "complete" && daysAgo(request.submitted_at) <= RECENT_DAYS,
  ).length;

  const byAgent = new Map<string, number>();
  for (const client of clients) {
    const who = client.recorded_by.trim() || "(nobody recorded)";
    byAgent.set(who, (byAgent.get(who) ?? 0) + 1);
  }

  const visitsByCode = new Map<string, { total: number; optedIn: number }>();
  for (const visit of visits) {
    const bucket = visitsByCode.get(visit.code) ?? { total: 0, optedIn: 0 };
    bucket.total += 1;
    if (visit.consent) bucket.optedIn += 1;
    visitsByCode.set(visit.code, bucket);
  }

  return {
    awaitingApproval,
    inFlight,
    failed,
    deliveredRecently,
    closings: {
      total: clients.length,
      recent: [...clients]
        .sort((a, b) => (a.recorded_at < b.recorded_at ? 1 : -1))
        .slice(0, 8)
        .map((client) => ({
          recorded_at: client.recorded_at,
          recorded_by: client.recorded_by,
          client_name: client.client_name,
          address: [client.address, client.city].filter(Boolean).join(", "),
        })),
      byAgent: [...byAgent.entries()]
        .map(([agent, count]) => ({ agent, count }))
        .sort((a, b) => b.count - a.count),
    },
    openHouses: houses
      .filter((house) => daysAgo(house.created_at) <= RECENT_DAYS)
      .sort((a, b) => (a.created_at < b.created_at ? 1 : -1))
      .map((house) => ({
        code: house.code,
        address: house.address,
        city: house.city,
        host: house.created_by,
        held_on: house.held_on,
        created_at: house.created_at,
        visits: visitsByCode.get(house.code)?.total ?? 0,
        optedIn: visitsByCode.get(house.code)?.optedIn ?? 0,
      })),
    mail: {
      sentToday: sent,
      cap: dailyCap(),
      relationshipBudget: relationshipBudget(),
    },
  };
}

export async function overview(): Promise<Overview> {
  await ensureTab(TABS.requests, HEADERS[TABS.requests]);

  const [requestRows, clients, houses, visits, sent] = await Promise.all([
    readTab(TABS.requests).then(rowsToObjects),
    getClients().catch(() => []),
    getOpenHouses().catch(() => []),
    getVisits().catch(() => []),
    sentToday().catch(() => 0),
  ]);

  return shape({ requestRows, clients, houses, visits, sent });
}
