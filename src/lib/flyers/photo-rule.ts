/**
 * The three photo slots do three different jobs:
 *
 *   hero  — what the property looks like from the street
 *   p2    — what the kitchen is like
 *   p3    — how the main living space feels
 *
 * Two more exteriors tell a buyer nothing the hero did not. So the small slots
 * are interiors by default, and only a MAJOR permanent outdoor feature earns
 * one of them — never both. Land and lots are the exception: there is no
 * kitchen to shoot, so exteriors are the whole story.
 *
 * Enforced from two columns the sweeper writes at pick time, photo_2_type and
 * photo_3_type. When they are absent this degrades to a warning, so listings
 * swept before the columns existed still render.
 */

export type PhotoKind =
  | "kitchen"
  | "living"
  | "dining"
  | "primary"
  | "interior_other"
  | "pool"
  | "shop"
  | "barn"
  | "waterfront"
  | "acreage"
  | "outdoor_living"
  | "view"
  | "exterior";

type KindClass = "interior" | "feature" | "exterior";

export const PHOTO_KINDS: Record<PhotoKind, KindClass> = {
  kitchen: "interior",
  living: "interior",
  dining: "interior",
  primary: "interior",
  interior_other: "interior",
  pool: "feature",
  shop: "feature",
  barn: "feature",
  waterfront: "feature",
  acreage: "feature",
  outdoor_living: "feature",
  view: "feature",
  exterior: "exterior",
};

/**
 * A feature swap is only justified if the listing agent thought it mattered
 * enough to write down. This is the objective half of the test — it is what
 * keeps the rule from becoming "whatever looked nice", which is how a flyer
 * ends up asserting a selling point nobody checked.
 */
const REMARK_HINTS: Partial<Record<PhotoKind, RegExp>> = {
  pool: /\bpool\b|\bgunite\b|\bswim(ming)?\b/i,
  shop: /\bshop\b|\bworkshop\b|\bgarage apartment\b|\bRV (port|cover)\b/i,
  barn: /\bbarn\b|\bstable\b|\bstall(s)?\b|\bloafing shed\b/i,
  waterfront: /\bwaterfront\b|\blake\b|\bpond\b|\bcreek\b|\bboat (house|dock)\b|\bdock\b/i,
  acreage: /\bacre(s|age)?\b|\bpasture\b|\bfenced and cross[- ]fenced\b/i,
  outdoor_living: /\boutdoor (kitchen|living)\b|\bcovered (patio|porch|deck)\b|\bpergola\b/i,
  view: /\bview(s)?\b|\boverlook(ing|s)?\b|\bbluff\b/i,
};

export type PhotoRuleInput = {
  photo2Type: string;
  photo3Type: string;
  propertyType: string;
  description: string;
};

export type PhotoRuleResult = {
  /** False only for a hard violation — the caller should hold the request. */
  ok: boolean;
  errors: string[];
  warnings: string[];
};

export function isLandListing(propertyType: string): boolean {
  // "Rural" and "Rural Acreage" are what this MLS calls land — together they
  // are 40 of LCR's active rows, so leaving them out would hold every one.
  return /land|lot|acreage|farm|ranch|rural/i.test(propertyType || "");
}

export function checkPhotoRule(input: PhotoRuleInput): PhotoRuleResult {
  const errors: string[] = [];
  const warnings: string[] = [];

  const t2 = (input.photo2Type || "").trim().toLowerCase();
  const t3 = (input.photo3Type || "").trim().toLowerCase();
  const land = isLandListing(input.propertyType);
  const remarks = input.description || "";

  // Not yet typed by the sweeper: warn, never block. Blocking here would hold
  // every listing swept before these columns existed.
  if (!t2 || !t3) {
    warnings.push(
      "photo_2_type / photo_3_type not set — photo rule not enforced for this listing",
    );
    return { ok: true, errors, warnings };
  }

  for (const [slot, value] of [
    ["photo_2", t2],
    ["photo_3", t3],
  ] as [string, string][]) {
    if (!(value in PHOTO_KINDS)) {
      errors.push(`${slot}_type "${value}" is not a recognised kind`);
    }
  }
  if (errors.length) return { ok: false, errors, warnings };

  const kinds = [PHOTO_KINDS[t2 as PhotoKind], PHOTO_KINDS[t3 as PhotoKind]];
  const features = ([t2, t3] as PhotoKind[]).filter(
    (kind) => PHOTO_KINDS[kind] === "feature",
  );

  // 1. never two outdoor features
  if (features.length > 1) {
    errors.push(
      `both small slots are outdoor features (${t2}, ${t3}) — at most one may be`,
    );
  }

  // 2. a feature swap replaces the living room, never the kitchen
  if (features.length === 1 && t2 !== "kitchen" && !land) {
    errors.push(
      `a feature swap must keep the kitchen in photo_2 (got ${t2}/${t3})`,
    );
  }

  // 3. the feature has to be supported by the remarks
  for (const feature of features) {
    const hint = REMARK_HINTS[feature];
    if (hint && !hint.test(remarks)) {
      errors.push(
        `photo typed "${feature}" but the MLS remarks never mention it — never invent a selling point`,
      );
    }
  }

  // 4. plain exteriors in a small slot only on land and lots
  const exteriors = kinds.filter((kind) => kind === "exterior").length;
  if (exteriors && !land) {
    errors.push(
      `plain exterior in a small slot on a ${input.propertyType || "residential"} listing — use kitchen and living`,
    );
  }
  if (exteriors && land) {
    warnings.push("land/lot listing: exteriors accepted in the small slots");
  }

  if (!errors.length && !(t2 === "kitchen" && t3 === "living") && !land) {
    warnings.push(
      `non-default pair (${t2}/${t3}) — allowed, but check it reads well small`,
    );
  }

  return { ok: errors.length === 0, errors, warnings };
}
