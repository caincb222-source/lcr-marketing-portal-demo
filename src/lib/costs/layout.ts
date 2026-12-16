import "server-only";
import type { Browser } from "playwright-core";
import { renderHtmlToPdf, type PdfResult } from "@/lib/flyers/pdf";
import type { FlyerAgent } from "@/lib/flyers/types";
import { renderMarkdown } from "@/lib/briefs/markdown";
import { formatMoney, trim, type CostLine, type CostSheet } from "@/lib/costs/data";
import {
  TREC,
  agentBlock,
  brandAssets,
  esc,
  masthead,
  sheetDocument,
} from "@/lib/market/sheet";

/**
 * The cost-to-own worksheet, on the same sheets as everything else.
 *
 * Two decisions in here are compliance, not design, and should not be
 * softened without someone re-reading the rules:
 *
 * 1. Every line prints its provenance in words, next to the figure. A reader
 *    must be able to tell at a glance which numbers we computed, which the
 *    agent typed in, and which nobody has. Colour alone does not carry that.
 *
 * 2. The lender block is on the same sheet as the total, not tucked onto the
 *    back page. A brokerage handing someone a monthly payment figure has to
 *    say in the same breath that it is not a lender and this is not a quote.
 *
 * The unsupplied lines are drawn as real rows with a dash, not omitted. A
 * worksheet that silently dropped taxes would print a total that looks like a
 * payment and is roughly half of one, which is the single worst thing this
 * document could do to a buyer.
 */

const COST_CSS = `
.stack { width:100%; border-collapse:collapse; margin-top:6px; }
.stack td { border-bottom:1px solid #ddd; padding:13px 0; vertical-align:top; }
.stack td.lab { font:700 1.02em 'Barlow Semi Condensed'; color:#111; padding-right:18px; }
.stack td.lab .prov { display:block; font:500 0.68em 'Barlow Semi Condensed'; letter-spacing:1.6px; text-transform:uppercase; margin-top:4px; }
.stack td.lab .prov.computed { color:var(--red); }
.stack td.lab .prov.supplied { color:#555; }
.stack td.lab .prov.unsupplied { color:#8a6a12; }
.stack td.why { font:400 0.82em/1.45 'Barlow Semi Condensed'; color:#555; padding-right:18px; }
.stack td.amt { font:700 1.18em 'Barlow Semi Condensed'; text-align:right; white-space:nowrap; color:#111; width:150px; }
.stack td.amt.none { color:#8a6a12; font-weight:500; font-size:0.95em; }
.stack tr.tot td { border-bottom:none; border-top:2px solid #111; padding-top:16px; }
.stack tr.tot td.lab { font-size:1.15em; }
.stack tr.tot td.amt { font-size:1.7em; }

.given { display:flex; flex-wrap:wrap; gap:0 34px; margin-top:10px; }
.given div { font:400 0.9em 'Barlow Semi Condensed'; color:#333; padding:5px 0; }
.given b { font-weight:700; color:#111; }

.warn { border-left:4px solid #8a6a12; background:#fdfaf2; padding:13px 16px; margin-top:16px; font:400 0.86em/1.5 'Barlow Semi Condensed'; color:#4a3c10; }
.lender { border:1.5px solid #111; padding:16px 18px; margin-top:20px; font:400 0.84em/1.5 'Barlow Semi Condensed'; color:#1a1a1a; }
.lender b { font:700 0.92em 'Barlow Semi Condensed'; letter-spacing:1.6px; text-transform:uppercase; color:var(--red); display:block; margin-bottom:7px; }
.src { font:400 0.75em/1.5 'Barlow Semi Condensed'; color:#555; margin-top:10px; }
`;

const PROVENANCE_WORD: Record<CostLine["provenance"], string> = {
  computed: "Computed",
  supplied: "You supplied",
  unsupplied: "Not supplied",
};

function lineRow(line: CostLine): string {
  const amount =
    line.monthly === null
      ? `<td class="amt none">—</td>`
      : `<td class="amt">${esc(formatMoney(line.monthly))}</td>`;

  return `<tr>
    <td class="lab">${esc(line.label)}<span class="prov ${line.provenance}">${esc(
      PROVENANCE_WORD[line.provenance],
    )}</span></td>
    <td class="why">${esc(line.note)}</td>
    ${amount}
  </tr>`;
}

/** The figures the agent typed, restated so the arithmetic can be checked. */
function givenBlock(data: CostSheet): string {
  const i = data.inputs;
  return `<div class="given">
    <div>Purchase price <b>${esc(formatMoney(i.price))}</b></div>
    <div>Down payment <b>${esc(formatMoney(i.downPayment))}</b> (${esc(trim(i.downPaymentPercent))}%)</div>
    <div>Loan amount <b>${esc(formatMoney(i.loanAmount))}</b></div>
    <div>Rate <b>${esc(trim(i.ratePercent))}%</b></div>
    <div>Term <b>${esc(String(i.termYears))} years</b></div>
  </div>`;
}

function totalRow(data: CostSheet): string {
  const label = data.partial ? "Monthly, so far" : "Monthly";
  return `<tr class="tot">
    <td class="lab">${esc(label)}</td>
    <td class="why">${
      data.partial
        ? "The lines marked <em>not supplied</em> are missing from this figure, so the real payment is higher than what is printed here."
        : `All ${data.lines.length} lines above, added up.`
    }</td>
    <td class="amt">${esc(formatMoney(data.total))}</td>
  </tr>`;
}

const LENDER_BLOCK = `<div class="lender">
  <b>What this is, and what it is not</b>
  Leslie Cain Realty is a real estate brokerage. It is not a lender, a mortgage
  broker, an insurer, or a taxing authority, and nothing on this page is an
  offer of credit, a rate quote, or a promise of what any loan will cost. The
  interest rate and term above were given to us by you or by the buyer's own
  lender; we did not supply them and we do not quote them. Only a lender's Loan
  Estimate says what a loan actually costs, only the appraisal district sets an
  assessed value, and only an insurer quotes a premium. Ask for all three before
  anyone relies on a number.
</div>`;

export function renderCostSheetHtml(data: CostSheet, agent: FlyerAgent): string {
  const B = brandAssets();
  const i = data.inputs;
  const heading = i.address || `A home in ${i.town}`;

  const rows = data.lines.map(lineRow).join("") + totalRow(data);

  const partialWarning = data.partial
    ? `<div class="warn">This worksheet is incomplete on purpose. Where a figure
       was not given to us we printed a dash rather than a guess, because a
       plausible-looking estimate of someone's tax or insurance bill is the kind
       of number a buyer plans around and then gets caught by. Fill the blanks in
       from the sources on the next page and the total closes.</div>`
    : "";

  const sheet1 = `<div class="sheet">
    ${masthead(B, "Cost to Own")}
    <h1 class="doc-title">${esc(heading)}</h1>
    <div class="doc-sub">What owning it would cost per month, worked from the
      figures you gave us — and marked, line by line, where each one came from.</div>
    <div class="sec fitbody">
      <h2>What you gave us</h2>
      ${givenBlock(data)}
      <h2 style="margin-top:26px">The monthly stack</h2>
      <table class="stack">${rows}</table>
      ${partialWarning}
      ${LENDER_BLOCK}
    </div>
    ${TREC}
  </div>`;

  const taxes = data.taxingEntitiesMd
    ? renderMarkdown(data.taxingEntitiesMd, { showHost: true })
    : `<p>This town's brief does not break out its taxing entities. Ask your agent
       which county appraisal district values the property; the district publishes
       every rate that applies to it.</p>`;

  const sheet2 = `<div class="sheet">
    ${masthead(B, i.town.toUpperCase())}
    <div class="sec fitbody">
      <h2>Where the rest of the numbers come from</h2>
      <h3>Who taxes this address</h3>
      ${taxes}
      <p class="src">Taken word for word from Leslie Cain Realty's written brief
      for ${esc(i.town)}. Rates change every year when the entities adopt their
      budgets — the links above are the ones that are current by definition.</p>

      <h3>What moves the number after closing</h3>
      <ul>
        <li>The appraisal district revalues the home, usually the January after a
          sale. A homestead exemption, once filed, caps how fast the taxable value
          can climb — but it has to be filed.</li>
        <li>Each taxing entity adopts a new rate every autumn.</li>
        <li>Insurance is repriced at renewal, and East Texas premiums move with
          roof age and storm history.</li>
        <li>Dues are set by a vote of the association's members.</li>
        <li>If the escrow account comes up short, the lender spreads the shortfall
          across the next twelve payments on top of everything above.</li>
      </ul>

      <h3>What is deliberately not on this worksheet</h3>
      <p>Closing costs, prepaid escrow, the option fee and the earnest money are
      one-time amounts at or before closing, not part of a monthly payment, and
      putting them here would blur two different questions. Utilities, maintenance
      and repairs are real costs of owning and are not financed, so they are not
      in the payment either. Ask for a written estimate of closing costs from the
      lender and a seller's disclosure from us.</p>
    </div>
    ${agentBlock(B, agent)}
    <div class="closing"><strong>Leslie Cain Realty.</strong> Worksheet prepared
      ${esc(data.generatedOn)} from figures supplied at that time. Not an offer of
      credit and not a loan estimate.</div>
    ${TREC}
  </div>`;

  return sheetDocument([sheet1, sheet2], COST_CSS);
}

export async function renderCostSheetPdf(
  data: CostSheet,
  agent: FlyerAgent,
  browser?: Browser,
): Promise<PdfResult> {
  return await renderHtmlToPdf(renderCostSheetHtml(data, agent), {
    browser,
    pageRanges: "1-2",
  });
}
