import "server-only";
import { readTab, rowsToObjects } from "@/lib/sheets";
import { rosterForAttribution } from "@/lib/market/roster-history";
import { TABS } from "@/lib/schema";
import {
  MIN_SAMPLE,
  PRICE_BANDS,
  median,
  selectSides,
  summarise,
} from "@/lib/market/stats";

/**
 * "What Leslie Cain Realty closed in this slice of the market."
 *
 * Both lead-facing pieces ask the same question of the archive - the market
 * brief about a town and band the reader picked, the pre-listing packet about
 * the seller's own town and expected range - so the question is answered in
 * one place. Two copies of this would eventually disagree, and the first
 * anyone would know is a seller and a lead holding different numbers for the
 * same town.
 */

/** These pieces describe two years of closings, so the maths must too. */
export const CLOSINGS_WINDOW_MONTHS = 24;

/** Re-exported so callers state the floor without importing two modules. */
export { MIN_SAMPLE };

/**
 * One side of the deal.
 *
 * count and the price range are facts about a set of closings. The medians
 * are gated at MIN_SAMPLE by `summarise` - the same rule the market reports
 * use - because a median off four sales looks like knowledge and is not.
 */
export type SideNumbers = {
  label: string;
  count: number;
  suppressed: boolean;
  reason: string | null;
  medianSoldPrice: number | null;
  soldPriceSample: number;
  medianPricePerSqft: number | null;
  pricePerSqftSample: number;
  low: number | null;
  high: number | null;
  typicalSqft: number | null;
  typicalBeds: number | null;
  typicalBaths: number | null;
};

export type ClosingsSlice = {
  windowMonths: number;
  minSample: number;
  /** LCR listed the home and sold it. */
  seller: SideNumbers;
  /** LCR represented the buyer. */
  buyer: SideNumbers;
  /**
   * Deals in BOTH sides because LCR held both. seller.count + buyer.count is
   * not a deal count and must never be printed as one.
   *
   * Scoped to the slice, not to the archive. See `sliceOf`.
   */
  overlap: number;
  generatedOn: string;
};

export function num(value: unknown): number | null {
  const cleaned = String(value ?? "").replace(/[$,]/g, "").trim();
  if (!cleaned) return null;
  const parsed = Number(cleaned);
  return Number.isFinite(parsed) ? parsed : null;
}

function collect(rows: Record<string, unknown>[], key: string): number[] {
  return rows
    .map((row) => num(row[key]))
    .filter((value): value is number => value !== null);
}

/**
 * B1..B5 are positions in PRICE_BANDS, not independent definitions.
 *
 * Area-Library numbered its bands off the same five-way split this codebase
 * uses. Deriving the bounds rather than restating them means the two can
 * never drift apart in silence.
 */
export function bandIndex(band: string): number {
  const index = Number(String(band).replace(/^B/i, "")) - 1;
  if (!Number.isInteger(index) || index < 0 || index >= PRICE_BANDS.length) {
    throw new Error(`Unknown price band "${band}"`);
  }
  return index;
}

/** "$150K - $250K" and "$150K–$250K" are the same band written two ways. */
export function normaliseBandLabel(label: string): string {
  return String(label ?? "")
    .replace(/[‒-―]/g, "-")
    .replace(/\s+/g, "")
    .toLowerCase();
}

/** Resolve a band written any of the ways we write it. Null if unknown. */
export function findBand(label: string): { index: number; label: string } | null {
  const wanted = normaliseBandLabel(label);
  if (!wanted) return null;
  const index = PRICE_BANDS.findIndex(
    (band) => normaliseBandLabel(band.label) === wanted,
  );
  return index < 0 ? null : { index, label: PRICE_BANDS[index].label };
}

export function sideNumbers(
  rows: Record<string, unknown>[],
  label: string,
): SideNumbers {
  const summary = summarise(rows, label);
  const prices = collect(rows, "sold_price");
  const sorted = [...prices].sort((a, b) => a - b);

  return {
    label,
    count: summary.count,
    suppressed: summary.suppressed,
    reason: summary.reason,
    medianSoldPrice: summary.medianSoldPrice,
    soldPriceSample: summary.soldPriceSample,
    medianPricePerSqft: summary.medianPricePerSqft,
    pricePerSqftSample: summary.pricePerSqftSample,
    low: sorted.length > 0 ? sorted[0] : null,
    high: sorted.length > 0 ? sorted[sorted.length - 1] : null,
    typicalSqft: median(collect(rows, "sqft")),
    typicalBeds: median(collect(rows, "beds")),
    typicalBaths: median(collect(rows, "baths")),
  };
}

/**
 * SoldArchive, not SoldListings.
 *
 * SoldListings is deliberately trimmed to a recent window so an agent cannot
 * order a "just sold" piece for a two-year-old closing. Everything here needs
 * the full 24 months, and reading the trimmed tab is what made the first
 * Lindale proof report one closing where the archive holds thirty.
 */
async function archive(): Promise<{
  soldRows: Record<string, unknown>[];
  agentRows: Record<string, unknown>[];
}> {
  const [soldRows, agentRows] = await Promise.all([
    readTab(TABS.soldArchive).then(rowsToObjects),
    /* The live roster PLUS everyone who has ever been on it. A row with no
       stored lcr_side is attributed by matching its agents against this list,
       and matching against today's roster alone disowns a closing the moment
       the agent who brought it resigns -- 75 of 1,145 archived rows as of the
       2026-09-02 audit. See market/roster-history.ts. */
    rosterForAttribution(),
  ]);
  return { soldRows, agentRows };
}

type Picked = ReturnType<typeof selectSides>;

/**
 * Both sides of one slice of the archive, and how many deals are in both.
 *
 * The overlap count has to be taken INSIDE the slice. `picked.overlap` is
 * every both-sides deal in the whole archive, and printing that beside one
 * town's closings claims more double-counting than the slice contains -- it
 * can be larger than either count sitting next to it, which reads as an
 * error in the numbers rather than a note about them. selectSides pushes the
 * same row object into both arrays when LCR held both ends, so identity is
 * the join and no key needs inventing.
 */
function sliceOf(
  picked: Picked,
  inScope: (row: Record<string, unknown>) => boolean,
): ClosingsSlice {
  const seller = picked.seller.filter(inScope);
  const buyer = picked.buyer.filter(inScope);

  return {
    windowMonths: picked.windowMonths,
    minSample: MIN_SAMPLE,
    seller: sideNumbers(seller, "We listed and sold it"),
    buyer: sideNumbers(buyer, "We represented the buyer"),
    overlap: overlapWithin(seller, buyer),
    generatedOn: new Date().toISOString().slice(0, 10),
  };
}

/**
 * How many closings in this pair of lists had LCR on both ends.
 *
 * Identity, not equality: two different homes that sold for the same price to
 * the same bed/bath count are two deals, and matching on their contents would
 * merge them. selectSides pushes one row object into both lists when it
 * classifies a deal as "both", so the object itself is the only identifier
 * that is guaranteed to be unique and guaranteed to be shared.
 */
export function overlapWithin(
  seller: Record<string, unknown>[],
  buyer: Record<string, unknown>[],
): number {
  const bothSides = new Set(buyer);
  return seller.filter((row) => bothSides.has(row)).length;
}

function inTown(town: string): (row: Record<string, unknown>) => boolean {
  const wanted = town.trim().toLowerCase();
  return (row) => String(row.city ?? "").trim().toLowerCase() === wanted;
}

/**
 * Every town LCR has actually closed in during the window, most closings
 * first. Fills the packet's town picker from the archive, so the list can
 * never offer a town we have nothing to say about.
 */
export async function closingTowns(): Promise<string[]> {
  const { soldRows, agentRows } = await archive();
  const picked = selectSides(soldRows, agentRows, {
    windowMonths: CLOSINGS_WINDOW_MONTHS,
  });

  const counts = new Map<string, number>();
  for (const row of [...picked.seller, ...picked.buyer]) {
    const city = String(row.city ?? "").trim();
    if (city) counts.set(city, (counts.get(city) ?? 0) + 1);
  }

  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .map(([city]) => city);
}

/**
 * The closings for one town in one price band, both sides, reported apart.
 *
 * Filtering runs through selectSides so the window, the implausible-price
 * floor and the LCR-side attribution are applied exactly as they are for the
 * published market reports - there is deliberately no second copy of those
 * three judgement calls anywhere.
 */
export async function closingsFor(
  town: string,
  bandLabel: string,
): Promise<ClosingsSlice> {
  const band = findBand(bandLabel);
  if (!band) throw new Error(`Unknown price band "${bandLabel}"`);
  const bounds = PRICE_BANDS[band.index];

  const { soldRows, agentRows } = await archive();
  const picked = selectSides(soldRows, agentRows, {
    windowMonths: CLOSINGS_WINDOW_MONTHS,
  });

  const townFilter = inTown(town);
  return sliceOf(picked, (row) => {
    if (!townFilter(row)) return false;
    const price = num(row.sold_price);
    return price !== null && price >= bounds.min && price < bounds.max;
  });
}

/**
 * The same question without a price band: one town, every closing in it,
 * several towns off one read of the archive.
 *
 * What the area and relocation guides ask. A guide covers the whole town, so
 * narrowing to a band and then describing the result as the town's market
 * would be the wrong number under the right heading.
 *
 * Batched because the relocation guide compares every town LCR works. Asking
 * one town at a time would re-read the archive and re-run the window,
 * price-floor and attribution passes once per town for an answer that does
 * not change between them.
 *
 * Keyed by lowercased town so a caller does not have to match the sheet's
 * capitalisation to find its own result.
 */
export async function closingsForTowns(
  towns: string[],
): Promise<Map<string, ClosingsSlice>> {
  const { soldRows, agentRows } = await archive();
  const picked = selectSides(soldRows, agentRows, {
    windowMonths: CLOSINGS_WINDOW_MONTHS,
  });

  const out = new Map<string, ClosingsSlice>();
  for (const town of towns) {
    out.set(town.trim().toLowerCase(), sliceOf(picked, inTown(town)));
  }
  return out;
}
