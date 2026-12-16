import "server-only";
import type { Browser } from "playwright-core";
import { renderHtmlToPdf, type PdfResult } from "@/lib/flyers/pdf";
import type { FlyerAgent } from "@/lib/flyers/types";
import { renderMarkdown } from "@/lib/briefs/markdown";
import { freshenFooter } from "@/lib/briefs/layout";
import { sideCards, count, money } from "@/lib/market/cards";
import type {
  AreaGuide,
  RelocationGuide,
  Table,
  TownProfile,
} from "@/lib/guides/data";
import {
  TREC,
  agentBlock,
  brandAssets,
  esc,
  masthead,
  sheetDocument,
} from "@/lib/market/sheet";

/**
 * The two guides, laid out on the same sheets as the market brief.
 *
 * Everything structural -- the 1275x1650 sheet, the fit pass, the TREC
 * assertions, the agent block -- comes from market/sheet.ts, so a guide and a
 * brief arriving in the same inbox read as the same brokerage. What is here
 * is the running order and the one table the brief does not have.
 */

/** Serialise a merged table back to markdown so it renders like every other. */
function tableMarkdown(table: Table): string {
  return [
    `| ${table.header.join(" | ")} |`,
    `| ${table.rule.join(" | ")} |`,
    ...table.rows.map((row) => `| ${row.join(" | ")} |`),
  ].join("\n");
}

/**
 * The full-market block, or nothing.
 *
 * The source line is rebuilt from the stored as-of date rather than carried
 * out of one brief's prose, because the table above it is a union of several
 * briefs and only the date is common to all of them.
 */
function fullMarketSection(profile: TownProfile): string {
  const table = profile.facts.fullMarket;
  if (!table) return "";

  return `<h2>The market, in numbers</h2>
    ${renderMarkdown(tableMarkdown(table))}
    <p class="src"><em>Full-market figures (every brokerage, not just ours):
    Zillow Research public data, as of ${esc(profile.facts.fullMarketAsOf)}.</em></p>`;
}

/** LCR's own closings for the town, in the shared two-card block. */
function closingsSection(profile: TownProfile): string {
  return `<h3>What Leslie Cain Realty itself closed in ${esc(profile.facts.town)}</h3>
    ${sideCards(profile.closings)}`;
}

const GUIDE_CSS = `
.src { font:400 0.75em/1.5 'Barlow Semi Condensed'; color:#555; margin-top:10px; }
.towns { width:100%; border-collapse:collapse; margin-top:14px; }
.towns th, .towns td { border-bottom:1px solid #ddd; padding:9px 10px; }
.towns thead th { font:700 0.78em 'Barlow Semi Condensed'; letter-spacing:1.4px; text-transform:uppercase; color:#666; border-bottom:1.5px solid #111; }
.towns thead th.grp { color:var(--red); }
.towns td { font:400 0.95em 'Barlow Semi Condensed'; color:#111; }
.towns td.town { font-weight:700; }
.towns td.n { text-align:right; }
`;

/**
 * Every town LCR works, side by side, out of nothing but closings.
 *
 * There is no ranking column and no verdict column. Which town suits a
 * household is not a thing this brokerage's transaction history knows, and a
 * "best for families" star would be an opinion printed as a finding.
 *
 * The two sides stay in separate columns for the reason they always do: a
 * deal where LCR held both ends sits in both, so a total would double it.
 */
function townsTable(profiles: TownProfile[]): string {
  const rows = profiles
    .map((profile) => {
      const { seller, buyer } = profile.closings;
      return `<tr>
        <td class="town">${esc(profile.facts.town)}</td>
        <td class="n">${count(seller.count)}</td>
        <td class="n">${money(seller.medianSoldPrice)}</td>
        <td class="n">${count(buyer.count)}</td>
        <td class="n">${money(buyer.medianSoldPrice)}</td>
      </tr>`;
    })
    .join("");

  return `<table class="towns">
    <thead>
      <tr>
        <th rowspan="2">Town</th>
        <th class="grp" colspan="2">We listed and sold</th>
        <th class="grp" colspan="2">We represented the buyer</th>
      </tr>
      <tr><th>Closings</th><th>Median</th><th>Closings</th><th>Median</th></tr>
    </thead>
    <tbody>${rows}</tbody>
  </table>`;
}

/** The last sheet: how to check us, who to call, the standing footer. */
function closingSheet(
  B: ReturnType<typeof brandAssets>,
  profile: TownProfile,
  agent: FlyerAgent,
  generatedOn: string,
): string {
  return `<div class="sheet">
    ${masthead(B, profile.facts.town.toUpperCase())}
    <div class="sec fitbody">
      <h2>Check our work</h2>
      ${renderMarkdown(profile.facts.sections.verify_md, { showHost: true })}
    </div>
    ${agentBlock(B, agent)}
    <div class="closing">${renderMarkdown(freshenFooter(profile.facts.sections.footer_md, generatedOn)).replace(/<\/?p[^>]*>/g, "")}</div>
    ${TREC}
  </div>`;
}

/** Three sheets: the numbers and the schools, the practical stuff, the check. */
export function renderAreaGuideHtml(
  data: AreaGuide,
  agent: FlyerAgent,
): string {
  const B = brandAssets();
  const town = data.town;

  const sheet1 = `<div class="sheet">
    ${masthead(B, "Area Guide")}
    <h1 class="doc-title">${esc(town.facts.town)}</h1>
    <div class="doc-sub">Prepared by Leslie Cain Realty. Every figure below is
      either public data with its source named, or our own closings.</div>
    <div class="sec fitbody">
      ${fullMarketSection(town)}
      ${closingsSection(town)}
      <h2 style="margin-top:30px">Schools</h2>
      ${renderMarkdown(town.facts.sections.schools_md, { showHost: true })}
    </div>
    ${TREC}
  </div>`;

  const sheet2 = `<div class="sheet">
    ${masthead(B, town.facts.town.toUpperCase())}
    <div class="sec fitbody">
      <h2>The practical stuff nobody tells you</h2>
      ${renderMarkdown(town.facts.sections.practical_md, { showHost: true })}
    </div>
    ${TREC}
  </div>`;

  return sheetDocument(
    [sheet1, sheet2, closingSheet(B, town, agent, data.generatedOn)],
    GUIDE_CSS,
  );
}

/**
 * Four sheets. The extra one is the comparison, and it comes first: someone
 * moving into the area has not picked a town yet, so leading with one town's
 * school district answers a question they have not asked.
 */
export function renderRelocationGuideHtml(
  data: RelocationGuide,
  agent: FlyerAgent,
): string {
  const B = brandAssets();
  const focus = data.focus;
  const all = [focus, ...data.others];

  const sheet1 = `<div class="sheet">
    ${masthead(B, "Relocation Guide")}
    <h1 class="doc-title">Moving to East Texas</h1>
    <div class="doc-sub">Prepared by Leslie Cain Realty for someone looking at
      ${esc(focus.facts.town)}. The towns below are the ones we work, and the
      figures are our own closings.</div>
    <div class="sec fitbody">
      <h2>The towns we work</h2>
      ${townsTable(all)}
      <p class="src">Leslie Cain Realty's own closed transactions over the last
      ${data.windowMonths} months — a real sample of a real book of business, not a
      scrape of the full MLS. Where we represented both the seller and the buyer the
      deal appears in both columns, so the two counts are not meant to be added. A
      median is shown only where there are at least ${data.minSample} closings behind
      it; below that we print a dash rather than a number that looks like knowledge.
      Figures recomputed ${esc(data.generatedOn)}.</p>
    </div>
    ${TREC}
  </div>`;

  const sheet2 = `<div class="sheet">
    ${masthead(B, focus.facts.town.toUpperCase())}
    <div class="sec fitbody">
      ${fullMarketSection(focus)}
      ${closingsSection(focus)}
      <h2 style="margin-top:30px">Schools</h2>
      ${renderMarkdown(focus.facts.sections.schools_md, { showHost: true })}
    </div>
    ${TREC}
  </div>`;

  const sheet3 = `<div class="sheet">
    ${masthead(B, focus.facts.town.toUpperCase())}
    <div class="sec fitbody">
      <h2>The practical stuff nobody tells you</h2>
      ${renderMarkdown(focus.facts.sections.practical_md, { showHost: true })}
    </div>
    ${TREC}
  </div>`;

  return sheetDocument(
    [sheet1, sheet2, sheet3, closingSheet(B, focus, agent, data.generatedOn)],
    GUIDE_CSS,
  );
}

export async function renderAreaGuidePdf(
  data: AreaGuide,
  agent: FlyerAgent,
  browser?: Browser,
): Promise<PdfResult> {
  return await renderHtmlToPdf(renderAreaGuideHtml(data, agent), {
    browser,
    pageRanges: "1-3",
  });
}

export async function renderRelocationGuidePdf(
  data: RelocationGuide,
  agent: FlyerAgent,
  browser?: Browser,
): Promise<PdfResult> {
  return await renderHtmlToPdf(renderRelocationGuideHtml(data, agent), {
    browser,
    pageRanges: "1-4",
  });
}
