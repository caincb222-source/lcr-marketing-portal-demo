/**
 * Market statistics over Leslie Cain Realty's own closings.
 *
 * Plain JS on purpose, like sheet-schema.mjs: the Next.js app imports it
 * through src/lib/market/stats.ts, and scripts/market-stats-check.mjs runs the
 * same code over the raw CSV so the numbers can be checked against the archive
 * without a browser or a Google credential.
 *
 * TWO SIDES, NEVER ONE NUMBER
 *
 * Representing a seller and representing a buyer are different services, and
 * the numbers mean different things: on a listing, LCR set the price and
 * produced the result; on a buyer-side deal the price was another brokerage
 * asking price and LCR's work was getting a client to it. Averaging them
 * answers no question anyone actually asks, so this module reports them apart
 * and never emits a combined figure.
 *
 * A deal where LCR held both sides is counted in BOTH - it really was both
 * services - which is exactly why the two counts must never be added. The
 * `overlap` field says how many deals sit in both so nobody sums them by
 * accident.
 *
 * WHAT THIS DELIBERATELY DOES NOT COMPUTE
 *
 * The build plan asked for count, median, $/sqft, days-on-market and
 * list-to-sold. Two of those are not honestly computable from the archive as
 * it stands, and both would look fine if you shipped them anyway:
 *
 *   days on market   `list_date` is populated on 6 of 1,137 sold rows (0.5%).
 *                    Historical DOM is unrecoverable - it was never captured.
 *
 *   list-to-sold     `list_price` equals `sold_price` on 1,076 of 1,137 rows
 *                    (94.6%), so the column holds the FINAL list price, not
 *                    the original. A ratio built on it would report ~100% for
 *                    every town and quietly erase every price reduction LCR
 *                    ever took.
 *
 * Both need the sweeper to capture `list_date` and `original_list_price` going
 * forward. Until then they are absent rather than wrong. Do not add them back
 * from these columns.
 */

/**
 * Below this many closings a median is an anecdote wearing a statistic's
 * clothes. Of the 58 towns in the archive only five clear it over a rolling
 * year on LCR-listed sales, which is exactly why the gate exists: publishing
 * "the median Hawkins home sold for X" off three sales is the kind of claim
 * 535.155(d)(11) calls misleading, and the kind that gets quoted back at a
 * listing table.
 */
export const MIN_SAMPLE = 10;

/** Rows outside this window are ignored; a market report is about recent sales. */
/**
 * A Texas home does not change hands for four figures. The sold archive carries
 * at least one lease filed as a sale - a Tyler duplex at $750 - and a single row
 * like that lands at $1/sqft against a band median near $99, dragging the whole
 * group with it. Rows under this floor are excluded and COUNTED, never silently
 * dropped, so the number is visible if it ever grows.
 */
export const MIN_PLAUSIBLE_SOLD_PRICE = 10_000;

export const DEFAULT_WINDOW_MONTHS = 12;

/**
 * Straight from the Homebuyer Brief SmartPlan design (2026-08-19), which drew
 * them from what leads actually type into Lofty. Using the same bands here
 * means a brief and a market report can never quote different numbers for
 * what a lead thinks is the same price range.
 */
export const PRICE_BANDS = [
  { label: "Under $150K", min: 0, max: 150_000 },
  { label: "$150K - $250K", min: 150_000, max: 250_000 },
  { label: "$250K - $350K", min: 250_000, max: 350_000 },
  { label: "$350K - $500K", min: 350_000, max: 500_000 },
  { label: "$500K+", min: 500_000, max: Infinity },
];

export function priceBand(value) {
  const price = num(value);
  if (price === null) return null;
  const band = PRICE_BANDS.find((b) => price >= b.min && price < b.max);
  return band ? band.label : null;
}

function num(value) {
  const cleaned = String(value ?? "").replace(/[$,]/g, "").trim();
  if (!cleaned) return null;
  const parsed = Number(cleaned);
  return Number.isFinite(parsed) ? parsed : null;
}

export function median(values) {
  const sorted = values.filter((v) => Number.isFinite(v)).sort((a, b) => a - b);
  if (sorted.length === 0) return null;
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1
    ? sorted[mid]
    : (sorted[mid - 1] + sorted[mid]) / 2;
}

/**
 * Which side of the deal LCR was on.
 *
 * The sweep only ever captures LCR transactions, so in principle every
 * archived row is ours. In practice this cannot be re-derived reliably from
 * the roster, because the roster is a list of people who work here TODAY: 75
 * rows belong to agents who have since left (Derek Harris alone accounts for
 * 32), and a naive roster check would quietly disown LCR's own history every
 * time someone resigns.
 *
 * So "unknown" does not mean "another broker's sale" - it means we can no
 * longer prove it was ours. Those rows are excluded from anything published
 * and reported as an exclusion count, because NAR 7.58 and NTREIS 16.01 make
 * advertising another participant's sales the expensive mistake, and an
 * undercount is the cheap one.
 *
 * The durable fix is an `lcr_side` column stamped by the sweeper at capture
 * time, when LCR-ness is known for certain. This function is the fallback for
 * rows written before that column existed.
 */
export function classifyLcrSide(row, rosterNames) {
  if (row.lcr_side) return String(row.lcr_side).trim().toLowerCase();

  const listed = rosterNames.has(
    String(row.listing_agent ?? "").trim().toLowerCase(),
  );
  const soldBy =
    rosterNames.has(String(row.selling_agent ?? "").trim().toLowerCase()) ||
    /leslie\s+cain/i.test(String(row.selling_office ?? ""));

  if (listed && soldBy) return "both";
  if (listed) return "listed";
  if (soldBy) return "sold";
  return "unknown";
}

export function buildRosterNames(agents) {
  const names = new Set();
  for (const agent of agents) {
    const name = String(agent.agent_name ?? "").trim().toLowerCase();
    if (name) names.add(name);
    for (const alias of String(agent.name_aliases ?? "").split("|")) {
      const cleaned = alias.trim().toLowerCase();
      if (cleaned) names.add(cleaned);
    }
  }
  return names;
}

function monthsAgo(isoDate, from) {
  const sold = Date.parse(String(isoDate ?? "").slice(0, 10));
  if (Number.isNaN(sold)) return null;
  return (from - sold) / (30.44 * 86_400_000);
}

/**
 * One group's numbers, or an honest refusal.
 *
 * `suppressed` is not an error state - it is the answer. A caller that renders
 * a report is expected to print the reason, not silently drop the group.
 *
 * EVERY STATISTIC CARRIES ITS OWN SAMPLE SIZE
 *
 * A group's closing count is NOT the sample behind each of its numbers. In the
 * real archive the "Under $150K" band holds 66 closings but only 24 of them
 * record square footage, so a $/sqft median there rests on 24 rows while the
 * headline reads 66. Gating on `rows.length` alone would let a group clear the
 * minimum on closings and still publish a $/sqft figure computed from three of
 * them - a number that reads as authoritative and is not. It really happens:
 * Grand Saline in the Under-$150K band shows 10 closings and 3 square footages.
 *
 * So each statistic is gated on the rows that actually fed it, and each ships
 * with the sample size that produced it. Anything about to print a number has
 * what it needs to say what that number stands on.
 */
export function summarise(rows, label) {
  const prices = rows.map((r) => num(r.sold_price)).filter((v) => v !== null);
  const perSqft = rows
    .map((r) => {
      const price = num(r.sold_price);
      const sqft = num(r.sqft);
      return price !== null && sqft && sqft > 0 ? price / sqft : null;
    })
    .filter((v) => v !== null);

  const suppressed = rows.length < MIN_SAMPLE;

  return {
    label,
    count: rows.length,
    suppressed,
    reason: suppressed ? `Fewer than ${MIN_SAMPLE} closings in the window` : null,
    medianSoldPrice:
      !suppressed && prices.length >= MIN_SAMPLE ? median(prices) : null,
    /** How many closings actually carried a sold price. */
    soldPriceSample: prices.length,
    medianPricePerSqft:
      !suppressed && perSqft.length >= MIN_SAMPLE ? median(perSqft) : null,
    /** How many closings carried BOTH a price and a usable square footage. */
    pricePerSqftSample: perSqft.length,
  };
}

function groupKey(row, groupBy) {
  if (groupBy === "priceBand") return priceBand(row.sold_price);
  if (groupBy === "cityAndBand") {
    const city = String(row.city ?? "").trim();
    const band = priceBand(row.sold_price);
    return city && band ? `${city} - ${band}` : null;
  }
  return String(row[groupBy] ?? "").trim() || null;
}

function sideReport(rows, groupBy) {
  const groups = new Map();
  for (const row of rows) {
    const key = groupKey(row, groupBy) || "(unspecified)";
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(row);
  }

  const reported = [];
  const withheld = [];
  for (const [key, groupRows] of groups) {
    const summary = summarise(groupRows, key);
    (summary.suppressed ? withheld : reported).push(summary);
  }
  reported.sort((a, b) => b.count - a.count);
  withheld.sort((a, b) => b.count - a.count);

  return { overall: summarise(rows, "All"), reported, withheld };
}

/**
 * The row-selection half of marketStats, on its own so anything that needs a
 * single slice of the archive (the brief maker asks for one town in one price
 * band) filters it EXACTLY the way the published reports do.
 *
 * Splitting it out rather than letting callers re-filter is the whole point:
 * the window, the implausible-price floor and the LCR-side attribution are
 * three separate judgement calls, and a second copy of them would drift.
 */
export function selectSides(soldRows, agents, options = {}) {
  const { windowMonths = DEFAULT_WINDOW_MONTHS, now = Date.now() } = options;

  const rosterNames = buildRosterNames(agents);

  let outsideWindow = 0;
  let unattributed = 0;
  let implausiblePrice = 0;
  let overlap = 0;
  const seller = [];
  const buyer = [];

  for (const row of soldRows) {
    const age = monthsAgo(row.sold_date, now);
    if (age === null || age > windowMonths || age < 0) {
      outsideWindow += 1;
      continue;
    }
    const price = num(row.sold_price);
    if (price !== null && price < MIN_PLAUSIBLE_SOLD_PRICE) {
      implausiblePrice += 1;
      continue;
    }
    const side = classifyLcrSide(row, rosterNames);
    if (side === "unknown") {
      unattributed += 1;
      continue;
    }
    if (side === "listed" || side === "both") seller.push(row);
    if (side === "sold" || side === "both") buyer.push(row);
    if (side === "both") overlap += 1;
  }

  return {
    windowMonths,
    seller,
    buyer,
    overlap,
    excluded: { outsideWindow, unattributed, implausiblePrice },
  };
}

export function marketStats(soldRows, agents, options = {}) {
  const { groupBy = "city" } = options;
  const picked = selectSides(soldRows, agents, options);

  return {
    windowMonths: picked.windowMonths,
    groupBy,
    /* Never add these two together: sellerSide.overall.count +
       buyerSide.overall.count double-counts every deal in `overlap`. */
    sellerSide: sideReport(picked.seller, groupBy),
    buyerSide: sideReport(picked.buyer, groupBy),
    overlap: picked.overlap,
    excluded: picked.excluded,
  };
}
