import "server-only";
import { readTab, rowsToObjects } from "@/lib/sheets";
import { TABS } from "@/lib/schema";
import { PRICE_BANDS } from "@/lib/market/stats";
import {
  CLOSINGS_WINDOW_MONTHS,
  MIN_SAMPLE,
  bandIndex,
  closingsFor,
  normaliseBandLabel,
  type SideNumbers,
} from "@/lib/market/closings";

/**
 * A market brief: the written half comes out of the Briefs tab, the numbers
 * are recomputed from the archive every time one is requested.
 *
 * The split is the whole design. Area-Library wrote 21 briefs against a
 * snapshot of the archive, and a brief that quoted those frozen figures would
 * be advertising last spring's market by the autumn. So the sheet stores only
 * the parts that do not move -- schools, taxes, commute, the Zillow
 * full-market table with its own as-of date on it -- and everything about
 * Leslie Cain Realty's own closings is derived at request time by
 * `closingsFor`, which the pre-listing packet also uses.
 */

/** Kept as a named export: several callers state the window explicitly. */
export const BRIEF_WINDOW_MONTHS = CLOSINGS_WINDOW_MONTHS;

export type { SideNumbers };

export type BriefRow = {
  brief_id: string;
  town: string;
  band: string;
  band_label: string;
  title: string;
  subtitle: string;
  full_market_md: string;
  full_market_as_of: string;
  schools_md: string;
  practical_md: string;
  insight_md: string;
  verify_md: string;
  footer_md: string;
  source_file: string;
  generated: string;
  status: string;
};

export type BriefData = {
  brief: BriefRow;
  windowMonths: number;
  minSample: number;
  /** LCR listed the home and sold it. */
  seller: SideNumbers;
  /** LCR represented the buyer. */
  buyer: SideNumbers;
  /** Deals counted in both sides. The two counts are never to be summed. */
  overlap: number;
  generatedOn: string;
};

/**
 * The stored band label and the canonical one must agree, or a brief is filed
 * under the wrong price range. A thrown error beats a quietly wrong document.
 */
function assertBandMatches(band: string, storedLabel: string): void {
  const canonical = PRICE_BANDS[bandIndex(band)].label;
  if (normaliseBandLabel(canonical) !== normaliseBandLabel(storedLabel)) {
    throw new Error(
      `Brief band ${band} says "${storedLabel}" but PRICE_BANDS says "${canonical}"`,
    );
  }
}

/** Human label for the picker and for matching a submitted answer back. */
export function briefLabel(row: Pick<BriefRow, "town" | "band_label">): string {
  return `${row.town} — ${row.band_label}`;
}

/** Loose match: the select stores its own label, and dashes travel badly. */
function labelKey(value: string): string {
  return String(value ?? "")
    .replace(/[‒-―]/g, "-")
    .replace(/\s+/g, "")
    .toLowerCase();
}

/** Every brief the sheet currently offers, in picker order. */
export async function getBriefs(): Promise<BriefRow[]> {
  const rows = rowsToObjects(await readTab(TABS.briefs));

  return rows
    .filter((row) => (row.status || "live").trim().toLowerCase() === "live")
    .map((row) => row as unknown as BriefRow)
    .sort(
      (a, b) =>
        a.town.localeCompare(b.town) || bandIndex(a.band) - bandIndex(b.band),
    );
}

/**
 * Resolve whatever the agent picked back to a brief row.
 *
 * The request form stores a select's visible label, so this has to accept the
 * label as well as the id. Anything it cannot resolve is an error rather than
 * a fallback: quietly sending the Tyler brief to someone who asked about
 * Mineola is worse than failing the request.
 */
export async function findBrief(answer: string): Promise<BriefRow | null> {
  const wanted = labelKey(answer);
  if (!wanted) return null;

  const briefs = await getBriefs();
  return (
    briefs.find(
      (row) =>
        labelKey(row.brief_id) === wanted || labelKey(briefLabel(row)) === wanted,
    ) ?? null
  );
}

/** The whole brief, written half and numeric half, ready to lay out. */
export async function buildBriefData(brief: BriefRow): Promise<BriefData> {
  assertBandMatches(brief.band, brief.band_label);

  const closings = await closingsFor(brief.town, brief.band_label);

  return {
    brief,
    windowMonths: closings.windowMonths,
    minSample: closings.minSample,
    seller: closings.seller,
    buyer: closings.buyer,
    overlap: closings.overlap,
    generatedOn: closings.generatedOn,
  };
}

/** Re-exported so a caller can state the floor without a second import. */
export { MIN_SAMPLE };
