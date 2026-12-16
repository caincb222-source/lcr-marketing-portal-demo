import "server-only";
import { TABS } from "@/lib/schema";
import { appendRow, readTab, rowsToObjects } from "@/lib/sheets";

/**
 * Everyone who has ever been on the roster.
 *
 * `classifyLcrSide` falls back to matching a closing's agents against the
 * roster whenever the archived row carries no stored `lcr_side` -- which is
 * every row written before the sweeper started stamping it. The roster is a
 * list of people who work here TODAY, and that gives the fallback a defect it
 * cannot see from the inside: the day an agent resigns and comes off the
 * Agents tab, every closing they ever brought stops counting.
 *
 * Nothing errors when that happens. The medians simply move. A town that
 * reported thirty closings last week reports twenty-eight this week, on a
 * document that says the figures were recomputed today, and the only person
 * who could catch it is someone who wrote the old number down.
 *
 * As of the 2026-09-02 audit that is 75 of 1,145 archived rows, 32 of them
 * inside the 24-month window the published pieces actually draw from.
 *
 * This tab is the memory the roster does not keep. It is append-only: a name
 * enters the first time it is seen on the live roster and never leaves.
 * "Was this an LCR deal in 2025" is a question about 2025, and the answer
 * must not change because somebody quits in 2027.
 *
 * What this is NOT is a second source of truth about who works here. It feeds
 * exactly one thing -- the attribution fallback in stats.mjs. Sign-in, the
 * agent block on a document, the headshot gate and every roster-based
 * revocation still read the live Agents tab and only the live Agents tab, so
 * removing an agent still ends their session and takes them out of the
 * portal within the hour. Only their history survives them.
 */

export type RosterSeenRow = {
  agent_name: string;
  name_aliases: string;
  first_seen: string;
  source: string;
};

/**
 * How two spellings of a name are judged to be the same person.
 *
 * Trim and lowercase, and deliberately nothing more. This must match what
 * `buildRosterNames` in stats.mjs does when it builds the lookup set, because
 * a key that sees through MORE than stats.mjs does would drop a spelling from
 * the history as a duplicate -- and then any archived row carrying that
 * spelling goes straight back to being disowned. Collapsing internal double
 * space is the tempting version of that mistake.
 */
function key(name: string): string {
  return String(name ?? "").trim().toLowerCase();
}

/**
 * The tab, or nothing.
 *
 * A missing or unreadable tab returns [] rather than throwing, and the reason
 * is a judgement the rest of this file depends on: falling back to [] is
 * exactly the behaviour that shipped before this tab existed -- an undercount.
 * stats.mjs already argues why that is the right way to fail, because NAR 7.58
 * and NTREIS 16.01 make advertising another broker's sales the expensive
 * mistake and leaving out our own the cheap one. A throw here would take the
 * guides, the briefs and the packets down with it to protect a number that is
 * merely a little low.
 */
export async function readRosterSeen(): Promise<RosterSeenRow[]> {
  try {
    const rows = rowsToObjects(await readTab(TABS.rosterSeen));
    return rows
      .map((row) => ({
        agent_name: String(row.agent_name ?? "").trim(),
        name_aliases: String(row.name_aliases ?? ""),
        first_seen: String(row.first_seen ?? ""),
        source: String(row.source ?? ""),
      }))
      .filter((row) => row.agent_name !== "");
  } catch {
    return [];
  }
}

/**
 * Live roster plus everyone who has ever been on it, de-duplicated.
 *
 * Shaped as plain rows carrying `agent_name` and `name_aliases` because that
 * is all `buildRosterNames` reads. Passing a longer list of the same shape
 * means stats.mjs needs no change at all: the maths that the standalone
 * market-stats-check script runs over raw CSV stays byte for byte the maths
 * the app runs.
 */
export function mergeRosters(
  live: Record<string, string>[],
  seen: RosterSeenRow[],
): Record<string, string>[] {
  const out: Record<string, string>[] = [...live];
  const have = new Set(live.map((row) => key(row.agent_name)));

  for (const row of seen) {
    /* A name on both lists keeps the LIVE row, aliases and all. The tab
       records a name once and never updates it, so an agent who has since
       married and had their aliases extended must not be represented by the
       older copy. */
    if (have.has(key(row.agent_name))) continue;
    have.add(key(row.agent_name));
    out.push({ agent_name: row.agent_name, name_aliases: row.name_aliases });
  }

  return out;
}

export async function rosterForAttribution(): Promise<
  Record<string, string>[]
> {
  const [live, seen] = await Promise.all([
    readTab(TABS.agents).then(rowsToObjects),
    readRosterSeen(),
  ]);
  return mergeRosters(live, seen);
}

/**
 * Record anyone on the live roster who is not in the tab yet.
 *
 * Called from the hourly fulfillment run, which is the only thing in this
 * system that wakes up on its own. That placement is the whole point: it does
 * not depend on anybody remembering to do it, and it does not depend on the
 * sweeper skill, which is a document Bob has to install rather than code that
 * ships with a deploy. An agent added on Tuesday is remembered by Tuesday
 * afternoon, before there is any chance of them leaving again.
 *
 * Idempotent and cheap. The steady state is one read and zero writes, so the
 * cron -- which is never retried and must therefore be safe to run twice --
 * pays almost nothing for it.
 *
 * This can only ever remember people it has seen. The agents who left before
 * the tab existed are invisible to it and have to be entered once by hand;
 * `source` is there to keep the two apart.
 */
export async function reconcileRosterSeen(): Promise<string[]> {
  const [live, seen] = await Promise.all([
    readTab(TABS.agents).then(rowsToObjects),
    readRosterSeen(),
  ]);

  const today = new Date().toISOString().slice(0, 10);
  const rows = rowsToAppend(live, seen, today);

  for (const row of rows) await appendRow(TABS.rosterSeen, row);

  return rows.map((row) => row[0]);
}

/**
 * The rows a reconcile would write, worked out before anything is written.
 *
 * Separated from the writing so the decision can be tested without a sheet,
 * and so the whole decision is made against one snapshot -- a name is checked
 * against the rows already queued as well as the rows already stored, which
 * is what stops a roster listing the same person twice from producing two.
 */
export function rowsToAppend(
  live: Record<string, string>[],
  seen: RosterSeenRow[],
  today: string,
): string[][] {
  const have = new Set(seen.map((row) => key(row.agent_name)));
  const rows: string[][] = [];

  for (const agent of live) {
    const name = String(agent.agent_name ?? "").trim();
    if (!name || have.has(key(name))) continue;
    have.add(key(name));
    rows.push([name, String(agent.name_aliases ?? ""), today, "roster"]);
  }

  return rows;
}
