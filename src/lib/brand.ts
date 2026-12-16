/**
 * Single source of truth for brand strings used in UI copy.
 * Tone: boutique, local, warm, independent — never corporate.
 */
export const BRAND = {
  company: "Leslie Cain Realty",
  shortName: "LCR",
  tagline: "Your KEY to SOLD",
  taglineFull: "Your KEY to SOLD in East Texas",
  website: "lesliecainrealty.com",
  offices: ["Tyler", "Lindale"],
  serviceArea:
    "Tyler, Lindale, Hideaway, Whitehouse, Bullard, Mineola and the rest of East Texas",
  portalName: "Marketing Studio",
  /* 22 TAC 531.20(b)(1): the link must point at the brokerage‵s COMPLETED
     IABS notice, not TREC‵s blank form. This is Leslie‵s signed IABS 1-2
     (TREC revision 11-03-2025), served from /public via a next.config rewrite
     so the public path stays readable. lesliecainrealty.com still needs its
     own copy - a link here does not satisfy the rule for that site. */
  iabsUrl: "/iabs-1-2.pdf" as string,
} as const;
