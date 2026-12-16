import "server-only";
import { getBriefs, type BriefRow } from "@/lib/briefs/data";
import {
  CLOSINGS_WINDOW_MONTHS,
  MIN_SAMPLE,
  closingsForTowns,
  type ClosingsSlice,
} from "@/lib/market/closings";

/**
 * Area guides and relocation guides: the brief's material, asked about a town
 * instead of a town-and-price-range.
 *
 * Nothing here is written. Area-Library wrote 21 briefs, one per town per
 * price band, and the sections that describe the TOWN rather than the band --
 * schools, utilities, taxes, commute, how to check our work -- are byte for
 * byte identical across every band of a given town. A guide is those sections
 * lifted verbatim, the town's full-market zip rows unioned across its briefs,
 * and the town's own closings recomputed now. There is no second body of copy
 * to keep true, because there is no second body of copy.
 *
 * Two things are deliberately left out:
 *
 * `insight_md` is the one section that genuinely differs band to band -- it is
 * about what happens at that price point -- so a town-level document cannot
 * carry it without picking a band's opinion and printing it as the town's.
 *
 * `band_label` never appears. A guide covers the whole town, and labelling it
 * with one range would misdescribe the numbers underneath.
 */

export const GUIDE_WINDOW_MONTHS = CLOSINGS_WINDOW_MONTHS;
export { MIN_SAMPLE };

/**
 * The sections that describe the town rather than the price band.
 *
 * Membership of this list is a claim about the sheet, so `townFacts` checks
 * it every time rather than trusting it. If Area-Library ever regenerates one
 * band of a town with different school text, the guide stops instead of
 * silently choosing which band speaks for the town.
 */
export const TOWN_SECTIONS = [
  "schools_md",
  "practical_md",
  "verify_md",
  "footer_md",
] as const;

export type TownSection = (typeof TOWN_SECTIONS)[number];

/**
 * A markdown table, cells already split.
 *
 * `rule` is the `|---|---:|` line. It is carried rather than regenerated
 * because it holds the column alignment, and a merged table that lost it
 * would print the money columns left-aligned against every other table in
 * the family.
 */
export type Table = { header: string[]; rule: string[]; rows: string[][] };

export type TownFacts = {
  town: string;
  /** Verbatim from the sheet, once the town's briefs are shown to agree. */
  sections: Record<TownSection, string>;
  /** Zip rows unioned across the town's briefs. Null when none parsed. */
  fullMarket: Table | null;
  /** The as-of date the sheet puts on the full-market figures. */
  fullMarketAsOf: string;
  /** Which bands the town has briefs for, in sheet order. Not printed. */
  bands: string[];
};

export type TownProfile = {
  facts: TownFacts;
  closings: ClosingsSlice;
};

export type AreaGuide = {
  kind: "area";
  town: TownProfile;
  windowMonths: number;
  minSample: number;
  generatedOn: string;
};

export type RelocationGuide = {
  kind: "relocation";
  /** The town the lead asked about. Gets the full treatment. */
  focus: TownProfile;
  /** Every other town LCR has briefs for, for the comparison table. */
  others: TownProfile[];
  windowMonths: number;
  minSample: number;
  generatedOn: string;
};

function tidy(value: unknown): string {
  return String(value ?? "").trim();
}

function townKey(value: string): string {
  return tidy(value).toLowerCase();
}

/* ---------------------------------------------------------------- tables */

function isTableRow(line: string): boolean {
  const trimmed = line.trim();
  return trimmed.startsWith("|") && trimmed.endsWith("|");
}

function cellsOf(line: string): string[] {
  return line
    .trim()
    .slice(1, -1)
    .split("|")
    .map((cell) => cell.trim());
}

/** The `|---|---:|` line markdown puts under a table header. */
function isRule(cells: string[]): boolean {
  return cells.length > 0 && cells.every((cell) => /^:?-{1,}:?$/.test(cell));
}

/**
 * The first markdown table in a block, or null when there is not one.
 *
 * Null rather than an empty table: a town whose briefs carry no full-market
 * block should print no full-market section at all, and an empty table would
 * print a header with nothing under it.
 */
export function parseTable(markdown: string): Table | null {
  const lines = tidy(markdown).split("\n").filter(isTableRow);
  if (lines.length < 2) return null;

  const header = cellsOf(lines[0]);
  const body = lines.slice(1).map(cellsOf);
  const rule = body.find(isRule) ?? header.map(() => "---");
  const rows = body.filter((cells) => !isRule(cells));

  return rows.length > 0 ? { header, rule, rows } : null;
}

/** Money out of a cell like "$307,281". Null when it is not money. */
function moneyIn(cell: string): number | null {
  const cleaned = tidy(cell).replace(/[$,]/g, "");
  if (!/^-?\d+(\.\d+)?$/.test(cleaned)) return null;
  const parsed = Number(cleaned);
  return Number.isFinite(parsed) ? parsed : null;
}

/**
 * Every zip the town's briefs mention, each row exactly as the sheet has it.
 *
 * Tyler's briefs each carry the three zips nearest their own price band, so
 * no single band's table is the town's table -- B1 shows 75702/75704/75707
 * and B3 shows 75701/75703/75706. The union is the honest town-level answer
 * and it is still nothing but rows the sheet already contains.
 *
 * A zip that appears in two briefs with different figures is a contradiction
 * in the sheet, and there is no way to pick a side that is not a guess, so it
 * throws. Same for two briefs whose tables have different columns.
 */
export function mergeTables(town: string, tables: Table[]): Table | null {
  const present = tables.filter((table): table is Table => table !== null);
  if (present.length === 0) return null;

  const { header, rule } = present[0];
  const headerKey = header.join("|");
  for (const table of present) {
    if (table.header.join("|") !== headerKey) {
      throw new Error(
        `${town}: full-market tables have different columns across the town's briefs`,
      );
    }
  }

  const byZip = new Map<string, string[]>();
  for (const table of present) {
    for (const row of table.rows) {
      const zip = row[0];
      const seen = byZip.get(zip);
      if (seen && seen.join("|") !== row.join("|")) {
        throw new Error(
          `${town}: zip ${zip} has two different full-market rows across the town's briefs`,
        );
      }
      if (!seen) byZip.set(zip, row);
    }
  }

  /* Most valuable first. The order is the guide's, not the sheet's -- the
     sheet has no town-level order to preserve, because it has no town-level
     table. Rows whose value cell will not parse sort last rather than
     sorting as zero and claiming to be the cheapest zip in town. */
  const rows = [...byZip.values()].sort((a, b) => {
    const left = moneyIn(a[1] ?? "");
    const right = moneyIn(b[1] ?? "");
    if (left === null && right === null) return a[0].localeCompare(b[0]);
    if (left === null) return 1;
    if (right === null) return -1;
    return right - left || a[0].localeCompare(b[0]);
  });

  return { header, rule, rows };
}

/* ----------------------------------------------------------------- towns */

/**
 * Fold a town's briefs into the one town-level document they agree on.
 *
 * The agreement check is the whole point. Every section here is about to be
 * printed as "what is true about this town", and it is only true about the
 * town if every band's brief says the same thing. Throwing names the town and
 * the section, which is a five-minute fix in the sheet; printing one band's
 * text as the town's is a wrong document that looks right.
 */
export function townFacts(town: string, briefs: BriefRow[]): TownFacts {
  const mine = briefs.filter((row) => townKey(row.town) === townKey(town));
  if (mine.length === 0) {
    throw new Error(`No live market briefs for "${town || "(blank)"}"`);
  }

  const sections = {} as Record<TownSection, string>;
  for (const section of TOWN_SECTIONS) {
    const values = mine.map((row) => tidy(row[section]));
    const first = values[0];
    const disagrees = values.findIndex((value) => value !== first);
    if (disagrees > 0) {
      throw new Error(
        `${town}: ${section} differs between briefs ${mine[0].brief_id} and ${mine[disagrees].brief_id} — it is not a town-level section`,
      );
    }
    sections[section] = first;
  }

  const asOf = mine.map((row) => tidy(row.full_market_as_of));
  const asOfDisagrees = asOf.findIndex((value) => value !== asOf[0]);
  if (asOfDisagrees > 0) {
    throw new Error(
      `${town}: full-market figures carry two different as-of dates (${asOf[0] || "(blank)"} and ${asOf[asOfDisagrees] || "(blank)"})`,
    );
  }

  return {
    town: tidy(mine[0].town),
    sections,
    fullMarket: mergeTables(
      town,
      mine
        .map((row) => parseTable(row.full_market_md))
        .filter((table): table is Table => table !== null),
    ),
    fullMarketAsOf: asOf[0],
    bands: mine.map((row) => row.band),
  };
}

/**
 * The distinct towns in a set of briefs, alphabetical.
 *
 * Deduped on a lowercased key but returned in the sheet's own spelling, so a
 * stray "lindale" row cannot put a second Lindale in the picker while the
 * label the agent sees stays the one the sheet wrote.
 */
export function townsIn(briefs: BriefRow[]): string[] {
  const seen = new Map<string, string>();
  for (const row of briefs) {
    const key = townKey(row.town);
    if (key && !seen.has(key)) seen.set(key, tidy(row.town));
  }
  return [...seen.values()].sort((a, b) => a.localeCompare(b));
}

/** Every town with at least one live brief, alphabetical. Fills the picker. */
export async function guideTowns(): Promise<string[]> {
  return townsIn(await getBriefs());
}

/**
 * Facts and closings for a set of towns, off one read of the archive.
 *
 * The facts are checked for every town BEFORE the archive is touched. A
 * relocation guide that is going to fail on Mineola's sheet data should fail
 * before it spends the read, not after.
 */
async function profilesFor(
  towns: string[],
  briefs: BriefRow[],
): Promise<TownProfile[]> {
  const facts = towns.map((town) => townFacts(town, briefs));
  const closings = await closingsForTowns(facts.map((one) => one.town));

  return facts.map((one) => {
    const slice = closings.get(townKey(one.town));
    if (!slice) throw new Error(`No closings computed for "${one.town}"`);
    return { facts: one, closings: slice };
  });
}

/** One town: its written sections, its zips, and what LCR closed there. */
export async function buildAreaGuide(town: string): Promise<AreaGuide> {
  const [profile] = await profilesFor([town], await getBriefs());
  return {
    kind: "area",
    town: profile,
    windowMonths: profile.closings.windowMonths,
    minSample: profile.closings.minSample,
    generatedOn: profile.closings.generatedOn,
  };
}

/**
 * The same material for someone who has not picked a town yet.
 *
 * A relocation lead's first question is which town, not what a house costs in
 * the one they named, so the guide leads with every town LCR works and what
 * it actually closed in each, then gives the town they asked about in full.
 * The comparison is built entirely out of closings; there is no ranking, no
 * "best for families", and no sentence about a town that the sheet did not
 * already say.
 */
export async function buildRelocationGuide(
  town: string,
): Promise<RelocationGuide> {
  const briefs = await getBriefs();
  const wanted = townFacts(town, briefs).town;

  const rest = townsIn(briefs).filter(
    (name) => townKey(name) !== townKey(wanted),
  );

  const [focus, ...others] = await profilesFor([wanted, ...rest], briefs);

  return {
    kind: "relocation",
    focus,
    others,
    windowMonths: focus.closings.windowMonths,
    minSample: focus.closings.minSample,
    generatedOn: focus.closings.generatedOn,
  };
}
