import "server-only";

/**
 * Who administers this, and who is allowed in without being on the roster.
 *
 * These are environment variables rather than a column on the Agents tab, and
 * that was not the first design. The first design put a `role` column in the
 * sheet — which the listing sweeper would have wiped on its next run, because
 * the sweeper REPLACES that tab wholesale from agents_database.csv. Admin would
 * have stopped working one night with no error anywhere.
 *
 * Keeping it here fixes that and buys two things worth having:
 *
 *   - Granting somebody administrative sight of every agent's work becomes an
 *     act that requires access to the deployment, not an edit to a spreadsheet
 *     cell that several people can reach.
 *   - The person who runs this system is not a licensed agent and is not in
 *     Lofty, so the sweeper would delete a roster row for him as "departed".
 *     PORTAL_STAFF lets him sign in without one.
 *
 * PORTAL_ADMIN_EMAILS: comma-separated addresses, each already on the roster.
 * PORTAL_STAFF:        comma-separated `email|Display Name` pairs for people who
 *                      are NOT agents and must never be offered as one.
 */

function splitList(raw: string): string[] {
  return (raw ?? "")
    .split(",")
    .map((part) => part.trim())
    .filter(Boolean);
}

export function adminEmails(): Set<string> {
  return new Set(
    splitList(process.env.PORTAL_ADMIN_EMAILS ?? "").map((value) =>
      value.toLowerCase(),
    ),
  );
}

/** address -> display name */
export function staffMembers(): Map<string, string> {
  const out = new Map<string, string>();
  for (const entry of splitList(process.env.PORTAL_STAFF ?? "")) {
    const [address = "", name = ""] = entry.split("|");
    const email = address.trim().toLowerCase();
    if (!email.includes("@")) continue;
    out.set(email, name.trim() || email.split("@")[0]);
  }
  return out;
}
