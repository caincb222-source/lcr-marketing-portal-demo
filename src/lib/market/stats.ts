/**
 * Typed view over the market-stats aggregation.
 *
 * The maths lives in stats.mjs (plain JS) so scripts/market-stats-check.mjs
 * can run the exact same code over the raw CSV without a build step. This file
 * just puts TypeScript types on it for the app.
 *
 * Seller side and buyer side are separate reports on purpose - see the header
 * of stats.mjs. They are different services and the two numbers answer
 * different questions, so there is deliberately no combined figure here to
 * reach for by accident.
 */
import * as raw from "./stats.mjs";

export type LcrSide = "listed" | "sold" | "both" | "unknown";

export type PriceBand = {
  label: string;
  min: number;
  max: number;
};

export type GroupSummary = {
  label: string;
  /** Closings in this group. NOT the sample behind every number below. */
  count: number;
  /** True when the group is below MIN_SAMPLE. Print the reason, do not hide it. */
  suppressed: boolean;
  reason: string | null;
  /** null when fewer than MIN_SAMPLE closings carried a price. */
  medianSoldPrice: number | null;
  /** How many closings actually carried a sold price. */
  soldPriceSample: number;
  /** null when fewer than MIN_SAMPLE closings carried price AND square footage. */
  medianPricePerSqft: number | null;
  /** How many closings carried BOTH a price and a usable square footage. */
  pricePerSqftSample: number;
};

export type SideReport = {
  overall: GroupSummary;
  reported: GroupSummary[];
  withheld: GroupSummary[];
};

export type MarketStats = {
  windowMonths: number;
  groupBy: string;
  /** LCR represented the seller. Includes deals where LCR held both sides. */
  sellerSide: SideReport;
  /** LCR represented the buyer. Includes deals where LCR held both sides. */
  buyerSide: SideReport;
  /**
   * Deals counted in BOTH reports because LCR represented both parties.
   * sellerSide.overall.count + buyerSide.overall.count is NOT a deal count:
   * it double-counts exactly this many. No combined total is exposed on
   * purpose, and none should be published.
   */
  overlap: number;
  excluded: {
    outsideWindow: number;
    /** Rows we can no longer prove were LCR deals - see classifyLcrSide. */
    unattributed: number;
    /** Rows priced below MIN_PLAUSIBLE_SOLD_PRICE - almost always leases. */
    implausiblePrice: number;
  };
};

export type MarketStatsOptions = {
  windowMonths?: number;
  now?: number;
  /** "city", "priceBand", "cityAndBand", or any raw sold-row field name. */
  groupBy?: string;
};

/* stats.mjs is plain JS, so TypeScript infers the loosest possible signatures
   from it and will not narrow `string` down to a union on its own. These are
   `as` casts rather than type annotations for that reason: an annotation makes
   the build fail, a cast asserts what stats.mjs actually guarantees. The casts
   are only honest while the types here are the complete set of values stats.mjs
   can return - widen both together or they quietly start lying. */
export const MIN_SAMPLE = raw.MIN_SAMPLE as number;
export const DEFAULT_WINDOW_MONTHS = raw.DEFAULT_WINDOW_MONTHS as number;
export const MIN_PLAUSIBLE_SOLD_PRICE = raw.MIN_PLAUSIBLE_SOLD_PRICE as number;
export const PRICE_BANDS = raw.PRICE_BANDS as PriceBand[];

export const priceBand = raw.priceBand as (value: unknown) => string | null;

export const median = raw.median as (values: number[]) => number | null;

export const classifyLcrSide = raw.classifyLcrSide as (
  row: Record<string, unknown>,
  rosterNames: Set<string>,
) => LcrSide;

export const buildRosterNames = raw.buildRosterNames as (
  agents: Record<string, unknown>[],
) => Set<string>;

export const marketStats = raw.marketStats as (
  soldRows: Record<string, unknown>[],
  agents: Record<string, unknown>[],
  options?: MarketStatsOptions,
) => MarketStats;

/**
 * The filtered row sets behind the two reports, for callers that need one
 * slice of the archive rather than the whole grouped report - the brief maker
 * asks for a single town in a single price band and still has to apply the
 * window, the price floor and the LCR-side attribution identically.
 *
 * seller and buyer are the SAME row objects that were passed in, so their
 * value type is whatever the caller read them as.
 */
export type SideSelection = {
  windowMonths: number;
  seller: Record<string, unknown>[];
  buyer: Record<string, unknown>[];
  overlap: number;
  excluded: {
    outsideWindow: number;
    unattributed: number;
    implausiblePrice: number;
  };
};

export const selectSides = raw.selectSides as (
  soldRows: Record<string, unknown>[],
  agents: Record<string, unknown>[],
  options?: MarketStatsOptions,
) => SideSelection;

/**
 * The one place a set of rows becomes a publishable summary, including the
 * MIN_SAMPLE suppression. Exported so the brief maker gates its numbers with
 * the same rule the market reports use rather than a second copy of it.
 */
export const summarise = raw.summarise as (
  rows: Record<string, unknown>[],
  label: string,
) => GroupSummary;
