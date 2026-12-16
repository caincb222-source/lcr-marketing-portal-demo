/**
 * 22 TAC 535.155 advertising guards.
 *
 * Everything here runs BEFORE a request is claimed for render, so a hit is
 * held for the desk instead of shipping on a finished-looking flyer.
 */

/**
 * 535.155(d)(11): an ad may not address the value of a property unless it
 * rests on a disclosed appraisal available on request. Flyer copy derives
 * from MLS remarks, so any listing can reproduce a banned phrase. Single
 * words are word-bounded ("steal" must not match "stainless steel").
 */
const VALUE_DENY_LIST: { label: string; pattern: RegExp }[] = [
  { label: "appraised value", pattern: /appraised\s+value/i },
  { label: "below market", pattern: /below\s+market/i },
  { label: "under market", pattern: /under\s+market/i },
  { label: "instant equity", pattern: /instant\s+equity/i },
  { label: "worth more than", pattern: /worth\s+more\s+than/i },
  { label: "steal", pattern: /\bsteal\b/i },
  { label: "bargain", pattern: /\bbargain\b/i },
];

/** Deny-listed value phrases present in the text; empty when clean. */
export function findValueLanguage(text: string): string[] {
  if (!text) return [];
  return VALUE_DENY_LIST.filter((entry) => entry.pattern.test(text)).map(
    (entry) => entry.label,
  );
}

/**
 * 535.155(d)(3),(d)(4),(d)(7): a title that implies an agent runs the
 * brokerage is banned for everyone, and "Broker" belongs to Leslie Cain
 * alone. The render path never prints a roster title (buildAgent in
 * flyers/data.ts hard-codes Broker for Leslie, the brokerage name for
 * everyone else) -- this guard exists for roster audits and for any future
 * surface that consumes the roster's title column. Agents surnamed Cain get
 * "Sales Agent", never a bare brokerage-sounding line presented as a title,
 * because a Cain on an LCR piece otherwise reads as running the brokerage.
 */
const BROKER_ONLY = "leslie cain";
const ALLOWED_TITLES = new Set([
  "sales agent",
  "associated broker",
  "broker associate",
  "realtor",
]);
const BANNED_TITLES = [
  "owner",
  "president",
  "ceo",
  "founder",
  "principal",
  "managing partner",
];

/** Returns "" when the roster title is usable, else the reason it is not. */
export function rosterTitleIssue(agentName: string, title: string): string {
  const name = agentName.trim().toLowerCase();
  const line = title.trim().toLowerCase();
  if (!line) return "";
  for (const banned of BANNED_TITLES) {
    if (line.includes(banned)) {
      return `Title "${title}" is banned by 535.155(d): implies running the brokerage`;
    }
  }
  if (line === "broker" && name !== BROKER_ONLY) {
    return `Only Leslie Cain may be titled "Broker" (535.155(d)(3))`;
  }
  if (line !== "broker" && !ALLOWED_TITLES.has(line)) {
    return `Title "${title}" is not in the approved list`;
  }
  return "";
}
