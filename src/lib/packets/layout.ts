import "server-only";
import type { Browser } from "playwright-core";
import { renderHtmlToPdf, type PdfResult } from "@/lib/flyers/pdf";
import type { FlyerAgent } from "@/lib/flyers/types";
import type { PacketData } from "@/lib/packets/data";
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
 * Six-page Letter pre-listing packet -- what an agent sends a seller before
 * the listing appointment.
 *
 * Owner's call, 2026-08-27: proof, not pitch. Every page here is either a
 * description of what actually happens, a list read off the live Services
 * tab, or a number out of the closing archive. There is no adjective about
 * Leslie Cain Realty anywhere in this file, and that is deliberate -- the
 * standing rule on this project is that we never invent a selling point, and
 * a pre-listing packet is exactly where one would be invented.
 *
 * Page 4 says in as many words that it is not a valuation of the seller's
 * property. 535.155(d)(11) is the reason, but it is also just true.
 */

const STEPS: [string, string][] = [
  [
    "The appointment",
    "We walk the house, talk through what you want out of the move and by when, and go through what comparable homes have actually done recently.",
  ],
  [
    "The price",
    "You set it. We bring the evidence — what sold, what it sold for, and how long it sat before it did.",
  ],
  [
    "Paperwork",
    "The listing agreement, the seller's disclosure notice, and the TREC forms that go with them. We go through each one rather than handing you a stack.",
  ],
  [
    "Photos",
    "A photographer shoots the house once it is ready. The checklist later in this packet is what ready means.",
  ],
  [
    "The MLS",
    "The listing goes live and syndicates out from there to the public portals.",
  ],
  [
    "The marketing",
    "The pieces listed on the next page start going out. Which ones and when depends on the house and on you.",
  ],
  [
    "Showings and feedback",
    "You hear what buyers said, not just how many came through.",
  ],
  [
    "Offers",
    "We go through each one with you in full. Price is one term out of several, and it is not always the one that matters most.",
  ],
  [
    "Contract to closing",
    "Inspection, appraisal, financing, title. This is the stretch where most deals need work, and it is the part you should expect to hear from us most.",
  ],
];

const PREP: string[] = [
  "Clear every horizontal surface you can — counters, nightstands, the top of the fridge.",
  "Put away family photos, diplomas, prescriptions and anything with a name on it.",
  "Every bulb working, and matched. Mismatched colour temperature is the single most common thing that makes a photo look wrong.",
  "Cars off the driveway and out of the street in front.",
  "Lawn cut, edges done, beds weeded. It is the first frame in every listing.",
  "Bins out of sight, hoses coiled, tools put away.",
  "Pet bowls, beds, crates and litter boxes stored for the day.",
  "Blinds open and set to the same height on every window in a room.",
  "Toilet lids down, bathmats straight, towels matching.",
  "Turn on every light in the house before the photographer arrives, including lamps.",
];

const QUESTIONS: string[] = [
  "How many homes have you closed in my price range in the last year, and where were they?",
  "What will you actually produce for my listing? Can I see an example of each?",
  "Who answers the phone when you are unavailable, and do they know my file?",
  "What is your plan if we get no showings in the first two weeks?",
  "What are the total costs to me at closing, itemised?",
  "What would you tell me if you thought my price was wrong?",
];

const CSS = `
.steps { counter-reset: step; }
.step { display:flex; gap:0.85em; margin:0.65em 0; }
.step .n { flex:0 0 auto; width:1.7em; height:1.7em; border-radius:50%; background:var(--red); color:#fff; font:700 0.8em/1.7em 'Barlow Semi Condensed'; text-align:center; }
.step .t { font:400 1em/1.5 'Barlow Semi Condensed'; color:#1a1a1a; }
.step .t b { font-weight:700; letter-spacing:0.5px; }

.asset { border-bottom:1px solid #ddd; padding:0.55em 0; }
.asset .an { font:700 1em 'Barlow Semi Condensed'; letter-spacing:1px; }
.asset .ad { font:400 0.88em/1.45 'Barlow Semi Condensed'; color:#444; margin-top:0.15em; }
.asset .av { font:500 0.75em 'Barlow Semi Condensed'; letter-spacing:1.2px; text-transform:uppercase; color:#7a1414; margin-top:0.25em; }

.contents li { font:500 1em/1.6 'Barlow Semi Condensed'; }
`;

function stepList(): string {
  return `<div class="steps">${STEPS.map(
    ([name, body], i) =>
      `<div class="step"><div class="n">${i + 1}</div><div class="t"><b>${esc(name)}.</b> ${esc(body)}</div></div>`,
  ).join("")}</div>`;
}

function assetList(data: PacketData): string {
  if (data.assets.length === 0) {
    return `<p>No marketing pieces are switched on right now. That is a fault on our side, not a description of your listing — ask us about it.</p>`;
  }
  return data.assets
    .map(
      (asset) => `<div class="asset">
        <div class="an">${esc(asset.name)}</div>
        <div class="ad">${esc(asset.description)}</div>
        ${asset.variants.length > 1 ? `<div class="av">${asset.variants.length} designs — ${esc(asset.variants.join(" · "))}</div>` : ""}
      </div>`,
    )
    .join("");
}

function bullets(items: string[]): string {
  return `<ul>${items.map((item) => `<li>${esc(item)}</li>`).join("")}</ul>`;
}

/** Builds the full six-sheet packet document. */
export function renderPacketHtml(data: PacketData, agent: FlyerAgent): string {
  const B = brandAssets();
  const r = data.request;

  const cover = `<div class="sheet">
    ${masthead(B, "Pre-Listing Packet")}
    <h1 class="doc-title">Prepared for ${esc(r.sellerName)}</h1>
    <div class="doc-sub">${esc(r.propertyAddress)}</div>
    <div class="sec fitbody">
      <p>Everything in this packet is one of two things: something that will actually
      happen to your listing, or a number out of Leslie Cain Realty's own closed
      transactions. There is nothing in here we cannot show you.</p>
      <h3>What is inside</h3>
      <ul class="contents">
        <li>What happens between now and the sign going up</li>
        <li>The marketing your listing gets — the actual list, not a menu</li>
        <li>What our closings look like in ${esc(r.town)} in your range</li>
        <li>What to do before the photographer comes</li>
        <li>Questions worth asking any agent you interview, including us</li>
      </ul>
    </div>
    ${agentBlock(B, agent)}
    <div class="closing"><strong>Leslie Cain Realty</strong> · Tyler (430) 235-2135 · Lindale (903) 594-8721 · lesliecainrealty.com<br>
    Prepared ${esc(data.generatedOn)}. Information deemed reliable but not guaranteed.</div>
    ${TREC}
  </div>`;

  const process = `<div class="sheet">
    ${masthead(B, "What Happens Next")}
    <div class="sec fitbody">
      <h2>Between now and the sign going up</h2>
      ${stepList()}
    </div>
    ${TREC}
  </div>`;

  const marketing = `<div class="sheet">
    ${masthead(B, "Your Marketing")}
    <div class="sec fitbody">
      <h2>What your listing gets</h2>
      <p class="aside">This is not a menu of what we could do. It is the list of pieces
      our agents can order for a listing today, read out of the system that builds them
      at the moment this packet was made.</p>
      ${assetList(data)}
    </div>
    ${TREC}
  </div>`;

  const numbers = `<div class="sheet">
    ${masthead(B, "Our Own Closings")}
    <div class="sec fitbody">
      <h2>${esc(r.town)} · ${esc(data.bandLabel)}</h2>
      <p class="aside">Your home is not any of these. This is what our own book of
      business looks like in your town and your range — a starting point for the pricing
      conversation, not a valuation of your property. A valuation is an appraisal, and
      that is a different document by a different person.</p>
      ${sideCards(data.closings)}
    </div>
    ${TREC}
  </div>`;

  const prep = `<div class="sheet">
    ${masthead(B, "Before The Photos")}
    <div class="sec fitbody">
      <h2>Before the photographer comes</h2>
      <p>Photos are the first thing every buyer sees and the only thing most of them
      ever see. A day of work here is worth more than anything else on this list.</p>
      ${bullets(PREP)}
    </div>
    ${TREC}
  </div>`;

  const questions = `<div class="sheet">
    ${masthead(B, "Ask Us Anything")}
    <div class="sec fitbody">
      <h2>Questions worth asking any agent</h2>
      <p>Including us. If an answer to any of these is vague, that is the answer.</p>
      ${bullets(QUESTIONS)}
    </div>
    ${agentBlock(B, agent)}
    <div class="closing"><strong>Leslie Cain Realty</strong> · Offices in Tyler and Lindale · lesliecainrealty.com<br>
    Prepared ${esc(data.generatedOn)} for ${esc(r.propertyAddress)}. Information deemed reliable but not guaranteed.</div>
    ${TREC}
  </div>`;

  return sheetDocument(
    [cover, process, marketing, numbers, prep, questions],
    CSS,
  );
}

/** Renders the packet to a print-ready six-page Letter PDF. */
export async function renderPacketPdf(
  data: PacketData,
  agent: FlyerAgent,
  browser?: Browser,
): Promise<PdfResult> {
  return await renderHtmlToPdf(renderPacketHtml(data, agent), {
    browser,
    pageRanges: "1-6",
  });
}
