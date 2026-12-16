import "server-only";
import { HEADERS, TABS } from "@/lib/schema";
import { ensureTab, readTab, rowsToObjects } from "@/lib/sheets";
import { findAgent } from "@/lib/data";
import { adminEmails, staffMembers } from "@/lib/auth/roles";

/**
 * The roster, read as an answer to "who is this, and what are they allowed to
 * do" rather than "who can be printed on a flyer".
 *
 * It reads the Agents tab directly instead of going through getAgents(), for
 * one reason: this is the identity check, and it must see the tab as it is now.
 * getAgents() is cached, which is right for rendering a typeahead and wrong for
 * deciding whether somebody who was removed this morning can still submit.
 */

export type Role = "agent" | "admin" | "staff";

export type Identity = {
  agent_name: string;
  email: string;
  phone: string;
  headshot_url: string;
  role: Role;
};

/**
 * The role is decided by the deployment, not by the sheet.
 *
 *   agent  an ordinary licensed agent - everyone, by default
 *   admin  an agent who also administers: Leslie, who is both
 *   staff  administers but is NOT an agent, and must never be offered as a
 *          listing agent or printed on anything
 *
 * See lib/auth/roles.ts for why this is not a column on the Agents tab: the
 * listing sweeper replaces that tab wholesale, and a permission stored there
 * would quietly disappear overnight.
 */
function roleFor(email: string, isStaff: boolean): Role {
  if (isStaff) return "staff";
  return adminEmails().has(email) ? "admin" : "agent";
}

export function isAdmin(role: Role): boolean {
  return role === "admin" || role === "staff";
}

/** Whether this person may be shown as the agent on a piece of marketing. */
export function canBeOnMarketing(role: Role): boolean {
  return role !== "staff";
}

function normaliseEmail(value: string): string {
  return (value ?? "").trim().toLowerCase();
}

export async function roster(): Promise<Identity[]> {
  await ensureTab(TABS.agents, HEADERS[TABS.agents]);
  return rowsToObjects(await readTab(TABS.agents))
    .filter((row) => (row.agent_name ?? "").trim())
    .map((row) => {
      const email = normaliseEmail(row.email ?? "");
      return {
        agent_name: (row.agent_name ?? "").trim(),
        email,
        phone: (row.phone ?? "").trim(),
        headshot_url: (row.headshot_url ?? "").trim(),
        role: roleFor(email, false),
      };
    })
    .filter((identity) => identity.email);
}

export async function identityByEmail(email: string): Promise<Identity | null> {
  const target = normaliseEmail(email);
  if (!target) return null;

  /* Staff are checked first and never read from the sheet at all. They are not
     agents, they are not in Lofty, and the sweeper would delete a roster row
     for them as a departure. */
  const staff = staffMembers().get(target);
  if (staff) {
    return {
      agent_name: staff,
      email: target,
      phone: "",
      headshot_url: "",
      role: "staff",
    };
  }

  return (await roster()).find((entry) => entry.email === target) ?? null;
}

/** Whatever they typed: a roster name, an alias, or their own address. */
export async function identify(input: string): Promise<Identity | null> {
  const value = (input ?? "").trim();
  if (!value) return null;
  return value.includes("@")
    ? identityByEmail(value)
    : identityByName(value);
}

/**
 * Name to identity, using the roster's own alias handling.
 *
 * findAgent already knows that "Aubree Smith" is Aubree Smith-Davis and that
 * the Harris Team answers to two people's names. Re-implementing that here
 * would give two different answers to the same question eventually.
 */
export async function identityByName(name: string): Promise<Identity | null> {
  const agent = await findAgent(name);
  if (!agent) return null;
  return identityByEmail(agent.email);
}
