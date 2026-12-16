import "server-only";
import type { Browser } from "playwright-core";
import { renderHtmlToPdf, type PdfResult } from "@/lib/flyers/pdf";
import type { FlyerAgent } from "@/lib/flyers/types";
import { renderMarkdown } from "@/lib/briefs/markdown";
import type { BriefData } from "@/lib/briefs/data";
import { sideCards } from "@/lib/market/cards";
import {
  TREC,
  agentBlock,
  brandAssets,
  esc,
  masthead,
  sheetDocument,
} from "@/lib/market/sheet";

/**
 * Three-page Letter market brief -- the piece an agent sends a lead who asked
 * what a given price buys in a given town.
 *
 * All the page chrome, the fit pass and the TREC assertions live in
 * market/sheet.ts, shared with the pre-listing packet. What is here is the
 * running order and nothing else.
 */

/**
 * The stored footer carries the date Area-Library generated the brief. The
 * numbers above it were recomputed just now, so leaving that date in place
 * would have the same page claim two different vintages -- and the older one
 * would be the one a reader took as the cutoff.
 *
 * Exported because the area and relocation guides print the same stored
 * footer over their own freshly computed numbers. A second copy of this
 * regex would be a second answer to "what date does the page claim".
 */
export function freshenFooter(footer: string, generatedOn: string): string {
  return String(footer ?? "").replace(
    /through \d{4}-\d{2}-\d{2}/,
    `through ${generatedOn}`,
  );
}

/** Builds the full three-sheet brief document. */
export function renderBriefHtml(data: BriefData, agent: FlyerAgent): string {
  const B = brandAssets();
  const d = data.brief;
  const cards = sideCards({
    windowMonths: data.windowMonths,
    minSample: data.minSample,
    seller: data.seller,
    buyer: data.buyer,
    overlap: data.overlap,
    generatedOn: data.generatedOn,
  });

  const sheet1 = `<div class="sheet">
    ${masthead(B, "Area Market Brief")}
    <h1 class="doc-title">${esc(d.title.replace(/^#\s*/, ""))}</h1>
    <div class="doc-sub">${esc(d.subtitle)}</div>
    <div class="sec fitbody">
      <h2>The market, in numbers</h2>
      ${renderMarkdown(d.full_market_md)}
      <h3>What Leslie Cain Realty itself closed here</h3>
      ${cards}
      <h2 style="margin-top:30px">Schools</h2>
      ${renderMarkdown(d.schools_md, { showHost: true })}
    </div>
    ${TREC}
  </div>`;

  const sheet2 = `<div class="sheet">
    ${masthead(B, d.town.toUpperCase())}
    <div class="sec fitbody">
      <h2>The practical stuff nobody tells you</h2>
      ${renderMarkdown(d.practical_md, { showHost: true })}
      <h2 style="margin-top:30px">One thing most buyers here get wrong</h2>
      ${renderMarkdown(d.insight_md)}
    </div>
    ${TREC}
  </div>`;

  const sheet3 = `<div class="sheet">
    ${masthead(B, d.town.toUpperCase())}
    <div class="sec fitbody">
      <h2>Check our work</h2>
      ${renderMarkdown(d.verify_md, { showHost: true })}
    </div>
    ${agentBlock(B, agent)}
    <div class="closing">${renderMarkdown(freshenFooter(d.footer_md, data.generatedOn)).replace(/<\/?p[^>]*>/g, "")}</div>
    ${TREC}
  </div>`;

  return sheetDocument([sheet1, sheet2, sheet3]);
}

/** Renders the brief to a print-ready three-page Letter PDF. */
export async function renderBriefPdf(
  data: BriefData,
  agent: FlyerAgent,
  browser?: Browser,
): Promise<PdfResult> {
  return await renderHtmlToPdf(renderBriefHtml(data, agent), {
    browser,
    pageRanges: "1-3",
  });
}
