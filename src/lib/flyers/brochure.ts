import "server-only";
import type { Browser } from "playwright-core";
import { brandAssets, fontFaceCss } from "@/lib/flyers/assets";
import { IC, SHARED_CSS, TREC, shot } from "@/lib/flyers/layouts";
import { renderHtmlToPdf, type PdfResult } from "@/lib/flyers/pdf";
import type { FlyerData } from "@/lib/flyers/types";

/**
 * Two-page Letter property brochure - the leave-behind that sits on the
 * kitchen island at a showing.
 *
 * Shares SHARED_CSS, IC, shot and TREC with the flyers so it reads as the
 * same family, and it is authored at the same 1275 x 1650 CSS px sheet, so
 * the same PDF scale lands it on Letter at physical size.
 *
 * Every .sheet carries the TREC footer, because every page is an
 * advertisement in its own right under 22 TAC 535.155(a). Broker name at
 * 28px carries (a)(2); the agent block on page 2 carries (a)(1).
 *
 * Design direction (approved 2026-08-25): the page-1 headline is the street
 * address, not an occasion word, and there is no top bar - that is what
 * separates a brochure from a Just Listed flyer.
 */

/** Optional teaser line under the address. Falls back to the first sentence. */
export type BrochureData = FlyerData & { teaser?: string };

function esc(value: string): string {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/** Escapes a URL for an attribute. */
function escAttr(value: string): string {
  return String(value).replace(/&/g, "&amp;").replace(/"/g, "&quot;");
}

/** First sentence of the remarks, used when no teaser was supplied. */
function firstSentence(text: string): string {
  const match = text.match(/^[\s\S]*?[.!?](?=\s|$)/);
  return (match ? match[0] : text).trim();
}

const CSS = `
/* Each .sheet is one Letter page. break-after keeps the PDF honest. */
.sheet { position:relative; width:1275px; height:1650px; overflow:hidden; background:#fff; break-after:page; page-break-after:always; }
.sheet:last-of-type { break-after:auto; page-break-after:auto; }

/* ---------- page 1 ---------- */
.p1-hero { height:962px; position:relative; }
.p1-badge { position:absolute; right:56px; bottom:56px; background:#000; color:#fff; font:700 46px 'Playfair Display'; padding:18px 40px 20px; letter-spacing:2px; }
.p1-badge .was { display:block; font:400 20px 'Barlow Semi Condensed'; letter-spacing:2px; color:#ddd; text-decoration:line-through; margin-top:6px; }
.p1-band { text-align:center; padding:42px 90px 0; }
.p1-band h1 { font:700 84px/1.05 'Playfair Display'; letter-spacing:5px; white-space:nowrap; }
.p1-band .cityrule { display:flex; align-items:center; justify-content:center; gap:16px; margin-top:20px; }
.p1-band .cityrule .d { width:9px; height:9px; background:var(--red); transform:rotate(45deg); flex:0 0 auto; }
.p1-band .city { font:500 27px 'Barlow Semi Condensed'; letter-spacing:6px; color:#222; }
.p1-band .teaser { font:400 24px/1.5 'Barlow Semi Condensed'; letter-spacing:1.5px; margin:20px auto 0; max-width:840px; color:#333; }
.p1-stats { display:flex; justify-content:center; gap:78px; margin-top:46px; }
.p1-stat { display:flex; align-items:center; gap:13px; }
.p1-stat svg { width:38px; height:38px; }
.p1-stat span { font:600 22px 'Barlow Semi Condensed'; letter-spacing:2.5px; }
.p1-mark { position:absolute; left:0; right:0; bottom:104px; display:flex; justify-content:center; }
.p1-mark img { width:330px; display:block; }

/* ---------- page 2 ---------- */
.p2-head { padding:52px 64px 0; display:flex; align-items:flex-end; }
.p2-head h2 { font:700 40px 'Barlow Semi Condensed'; letter-spacing:4px; }
.p2-head img { margin-left:auto; width:210px; }
.p2-rule { margin:16px 64px 0; display:flex; align-items:center; gap:9px; }
.p2-rule .l { height:2px; background:#111; flex:1; }
.p2-rule .d { width:10px; height:10px; background:var(--red); transform:rotate(45deg); }
.p2-grid { display:flex; gap:22px; padding:28px 64px 0; height:530px; }
.p2-grid > div { flex:1; }
.p2-desc { padding:34px 64px 0; font:400 23px/1.62 'Barlow Semi Condensed'; text-align:justify; color:#1a1a1a; }
.p2-details { padding:30px 64px 0; }
.p2-details h3 { font:700 26px 'Barlow Semi Condensed'; letter-spacing:3px; margin-bottom:14px; }
.p2-lists { display:flex; gap:64px; }
.p2-lists ul { list-style:none; flex:1; }
.p2-lists li { font:500 21px/1.95 'Barlow Semi Condensed'; padding-left:21px; position:relative; }
.p2-lists li:before { content:""; position:absolute; left:0; top:14px; width:7px; height:7px; background:var(--red); transform:rotate(45deg); }
.p2-agent { position:absolute; left:64px; right:64px; bottom:104px; border-top:1.5px solid #111; padding-top:26px; display:flex; align-items:center; }
.p2-agent .who { margin-left:26px; }
.p2-agent .nm { font:700 32px 'Playfair Display'; }
.p2-agent .nm span { font:400 23px 'Playfair Display'; color:#333; }
.p2-agent .row { font:500 18px 'Barlow Semi Condensed'; letter-spacing:1.5px; margin-top:8px; display:flex; gap:10px; align-items:center; color:#222; }
.p2-agent .row svg { width:16px; height:16px; }
.p2-agent .brandwrap { margin-left:auto; }
.p2-agent .brandwrap img { width:330px; display:block; }
`;

/**
 * Two independent fits, both settled before __FIT_DONE__ so the PDF renderer
 * waits on one flag:
 *   (a) page 1 - shrink a long street address until it fits on one line;
 *   (b) page 2 - shrink the remarks until the details block clears the agent
 *       block, which is absolutely positioned and will not move.
 */
const FIT = `<script>
(function () {
  function run() {
    var addr = document.querySelector(".p1-addr");
    if (addr) {
      var asize = 84, asteps = 0;
      while (addr.scrollWidth > addr.clientWidth && asize > 46 && asteps < 80) {
        asize -= 2;
        addr.style.fontSize = asize + "px";
        asteps++;
      }
      window.__FIT_ADDR__ = asize;
    }

    var region = document.querySelector(".p2-details");
    var floor = document.querySelector(".p2-agent");
    var nodes = [].slice.call(document.querySelectorAll(".p2-desc"));
    if (!region || !floor || !nodes.length) { window.__FIT_DONE__ = true; return; }
    var gap = 14;
    var over = function () {
      return region.getBoundingClientRect().bottom > floor.getBoundingClientRect().top - gap;
    };
    var size = 23, steps = 0;
    while (over() && size > 16 && steps < 80) {
      size = Math.round((size - 0.5) * 10) / 10;
      for (var i = 0; i < nodes.length; i++) nodes[i].style.fontSize = size + "px";
      steps++;
    }
    window.__FIT_SIZE__ = size;
    window.__FIT_STEPS__ = steps;
    window.__FIT_OVERFLOW__ = over();
    window.__FIT_DONE__ = true;
  }
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(run);
  else window.addEventListener("load", run);
})();
<\/script>`;

/** Builds the full two-sheet brochure document. */
export function renderBrochureHtml(d: BrochureData): string {
  const B = brandAssets();
  const teaser = d.teaser?.trim() || firstSentence(d.desc);

  const badge = d.badge_sub
    ? `<div class="p1-badge">${esc(d.badge)}<span class="was">${esc(d.badge_sub)}</span></div>`
    : `<div class="p1-badge">${esc(d.badge)}</div>`;

  return (
    `<!doctype html><html><head><meta charset="utf-8"><style>${fontFaceCss()}${SHARED_CSS}
.shot { border-radius:50%; overflow:hidden; flex:0 0 auto; }
.shot.ini { background:#efefef; border:1px solid #ddd; display:flex; align-items:center; justify-content:center; font-family:'Playfair Display'; font-weight:700; color:var(--red); overflow:hidden; }
${CSS}</style></head><body>

<div class="sheet">
  <div class="p1-hero"><img class="ph" src="${escAttr(d.photos[0])}">${badge}</div>
  <div class="p1-band">
    <h1 class="p1-addr">${esc(d.addr.toUpperCase())}</h1>
    <div class="cityrule"><div class="d"></div><div class="city">${esc(d.csz.toUpperCase())}</div><div class="d"></div></div>
    <div class="teaser">${esc(teaser)}</div>
  </div>
  <div class="p1-stats">${d.stats
    .map((s) => `<div class="p1-stat">${IC[s[0]]}<span>${esc(s[1])}</span></div>`)
    .join("")}</div>
  <div class="p1-mark"><img src="${escAttr(B.lockup)}"></div>
  ${TREC}
</div>

<div class="sheet">
  <div class="p2-head"><h2>${esc(d.h3 || "ABOUT THIS HOME")}</h2><img src="${escAttr(B.square)}"></div>
  <div class="p2-rule"><div class="l"></div><div class="d"></div></div>
  <div class="p2-grid"><div><img class="ph" src="${escAttr(d.photos[1])}"></div><div><img class="ph" src="${escAttr(d.photos[2])}"></div></div>
  <p class="p2-desc">${esc(d.desc)}</p>
  <div class="p2-details">
    <h3>LISTING DETAILS</h3>
    <div class="p2-lists">
      <ul>${d.details
        .slice(0, 3)
        .map((x) => `<li>${esc(x)}</li>`)
        .join("")}</ul>
      <ul>${d.details
        .slice(3)
        .map((x) => `<li>${esc(x)}</li>`)
        .join("")}</ul>
    </div>
  </div>
  <div class="p2-agent">
    ${shot(d.agent, 148)}
    <div class="who">
      <div class="nm" data-contact data-agent-name>${esc(d.agent.name)}${
        d.agent.titlePretty ? ` &nbsp;<span>| &nbsp;${esc(d.agent.titlePretty)}</span>` : ""
      }</div>
      <div class="row" data-contact>${IC.phone}${esc(d.agent.phone)}</div>
      <div class="row" data-contact>${IC.mail}${esc(d.agent.email.toLowerCase())}</div>
      <div class="row" data-contact>${IC.globe}www.lesliecainrealty.com</div>
    </div>
    <div class="brandwrap"><img src="${escAttr(B.landscape)}"></div>
  </div>
  ${TREC}
</div>
` + `${FIT}</body></html>`
  );
}

/** Renders the brochure to a print-ready two-page Letter PDF. */
export async function renderBrochurePdf(
  data: BrochureData,
  browser?: Browser,
): Promise<PdfResult> {
  return await renderHtmlToPdf(renderBrochureHtml(data), { browser, pageRanges: "1-2" });
}
