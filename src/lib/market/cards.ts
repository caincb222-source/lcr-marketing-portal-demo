import "server-only";
import type { ClosingsSlice, SideNumbers } from "@/lib/market/closings";

/**
 * The two closing cards, drawn once for everybody.
 *
 * The market brief and the pre-listing packet both show "what Leslie Cain
 * Realty closed in this slice". A seller and a lead can easily end up holding
 * both pieces about the same town in the same week, so the cards are built
 * here rather than twice - identical wording, identical rounding, identical
 * rules about what is withheld.
 *
 * TYPEFACE RULE: every figure is Barlow Semi Condensed. Playfair Display is a
 * title face only -- its default figures are oldstyle and its dash renders as
 * a hairline against bold digits.
 */

function esc(value: string): string {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export function money(value: number | null): string {
  if (value === null) return "—";
  return `$${Math.round(value).toLocaleString("en-US")}`;
}

export function count(value: number | null, digits = 0): string {
  if (value === null) return "—";
  return value.toLocaleString("en-US", {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
}

/** "1,664 sqft · 3 bed / 2.0 bath · $180/sqft", skipping what is missing. */
function typicalHome(side: SideNumbers): string {
  const parts: string[] = [];
  if (side.typicalSqft !== null) parts.push(`${count(side.typicalSqft)} sqft`);
  if (side.typicalBeds !== null && side.typicalBaths !== null) {
    parts.push(`${count(side.typicalBeds)} bed / ${count(side.typicalBaths, 1)} bath`);
  }
  if (side.medianPricePerSqft !== null) {
    parts.push(`${money(side.medianPricePerSqft)}/sqft`);
  }
  return parts.join(" · ");
}

/**
 * One side of the deal as a card.
 *
 * A side under MIN_SAMPLE still prints. The count and the price range are the
 * closings themselves rather than an inference from them, so they always run;
 * the median simply is not there. Bob's call, 2026-08-27: a row that says
 * "Not published" invites the question rather than answering it, and the
 * closing count sitting right above it already tells a reader how thin the
 * sample is.
 */
function sideCard(side: SideNumbers): string {
  if (side.count === 0) {
    return `<div class="side">
      <div class="side-h">${esc(side.label)}</div>
      <div class="side-empty">No closings in this range in the window.</div>
    </div>`;
  }

  const rows: string[] = [
    `<div class="kv"><span>Closings</span><b>${count(side.count)}</b></div>`,
  ];

  if (side.medianSoldPrice !== null) {
    rows.push(
      `<div class="kv"><span>Median sold price</span><b>${money(side.medianSoldPrice)}</b></div>`,
    );
  }

  rows.push(
    `<div class="kv"><span>Range</span><b>${money(side.low)} – ${money(side.high)}</b></div>`,
  );

  const typical = typicalHome(side);
  if (typical) {
    rows.push(`<div class="kv"><span>Typical home</span><b>${esc(typical)}</b></div>`);
  }

  return `<div class="side">
    <div class="side-h">${esc(side.label)}</div>
    ${rows.join("")}
  </div>`;
}

/**
 * Both cards plus the note that keeps them honest.
 *
 * The note is not decoration. It says the figures are LCR's own book rather
 * than the whole MLS, and it tells the reader in words that the two counts
 * are not meant to be added -- a deal where LCR held both sides appears in
 * both columns, and no combined figure exists anywhere in this codebase.
 */
export function sideCards(slice: ClosingsSlice): string {
  return `<div class="sides">${sideCard(slice.seller)}${sideCard(slice.buyer)}</div>
    <div class="sides-note">Leslie Cain Realty's own closed transactions over the last
    ${slice.windowMonths} months — a real sample of a real book of business, not a scrape of the
    full MLS. Where we represented both the seller and the buyer the deal appears in both
    columns, so the two counts are not meant to be added. Figures recomputed
    ${esc(slice.generatedOn)}.</div>`;
}

/** Sized in em so a page that grows its body text grows the cards with it. */
export const CARDS_CSS = `
.sides { display:flex; gap:24px; margin-top:14px; }
.side { flex:1; border:1.5px solid #111; padding:20px 22px 22px; }
.side-h { font:700 0.95em 'Barlow Semi Condensed'; letter-spacing:2.4px; text-transform:uppercase; color:var(--red); border-bottom:1px solid #ddd; padding-bottom:10px; margin-bottom:12px; }
.side-empty { font:400 0.9em/1.5 'Barlow Semi Condensed'; color:#555; }
.kv { display:flex; align-items:baseline; gap:12px; margin:9px 0; }
.kv span { font:500 0.8em 'Barlow Semi Condensed'; letter-spacing:1.4px; text-transform:uppercase; color:#666; flex:0 0 auto; }
.kv b { font:700 1em 'Barlow Semi Condensed'; margin-left:auto; text-align:right; color:#111; }
.sides-note { font:400 0.75em/1.5 'Barlow Semi Condensed'; color:#555; font-style:italic; margin-top:14px; }
`;
