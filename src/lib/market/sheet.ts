import "server-only";
import { brandAssets, fontFaceCss } from "@/lib/flyers/assets";
import { IC, SHARED_CSS, TREC, shot } from "@/lib/flyers/layouts";
import type { FlyerAgent } from "@/lib/flyers/types";
import { CARDS_CSS } from "@/lib/market/cards";

/**
 * The shared page chrome for LCR's multi-sheet Letter documents -- the market
 * brief and the pre-listing packet today, anything similar later.
 *
 * Authored at the same 1275 x 1650 CSS px sheet as the flyers and the
 * brochure, so the same PDF scale lands it on Letter at physical size, and it
 * shares SHARED_CSS and TREC with them so it reads as the same family.
 *
 * Every .sheet carries the TREC footer, because every page is an
 * advertisement in its own right under 22 TAC 535.155(a). The broker line is
 * 28px and the largest contact glyph on the agent block is 30px, which clears
 * (a)(2)'s half-the-largest floor with room; do not raise the agent name
 * without raising the broker line with it.
 *
 * The compliance assertions below live here rather than in each layout for
 * exactly one reason: a guard that exists in two copies is a guard that will
 * eventually only be half true.
 *
 * TYPEFACE RULE: every figure is Barlow Semi Condensed. Playfair Display is a
 * title face and nothing else -- its default figures are oldstyle and its
 * dash renders as a hairline against bold digits.
 */

export type Brand = ReturnType<typeof brandAssets>;

export function esc(value: string): string {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

const SHEET_CSS = `
.sheet { position:relative; width:1275px; height:1650px; overflow:hidden; background:#fff; break-after:page; page-break-after:always; }
.sheet:last-of-type { break-after:auto; page-break-after:auto; }

.masthead { display:flex; align-items:flex-end; padding:56px 72px 0; }
.masthead .eyebrow { font:600 22px 'Barlow Semi Condensed'; letter-spacing:6px; color:var(--red); }
.masthead img { margin-left:auto; width:250px; }

.rule { margin:18px 72px 0; display:flex; align-items:center; gap:9px; }
.rule .l { height:2px; background:#111; flex:1; }
.rule .d { width:10px; height:10px; background:var(--red); transform:rotate(45deg); flex:0 0 auto; }

h1.doc-title { font:700 60px/1.12 'Playfair Display'; padding:30px 72px 0; letter-spacing:1px; }
.doc-sub { font:400 24px/1.5 'Barlow Semi Condensed'; padding:14px 72px 0; color:#333; letter-spacing:0.4px; }

.sec { padding:34px 72px 0; }
.sec > h2 { font:700 30px 'Barlow Semi Condensed'; letter-spacing:3.5px; text-transform:uppercase; border-bottom:2px solid #111; padding-bottom:10px; margin-bottom:18px; }

/* The fit pass shrinks or grows this and nothing else. The TREC block, the
   masthead and the agent block are fixed points the copy has to fit between. */
.fitbody { font-size:21px; }
.fitbody h3 { font:700 1.12em 'Barlow Semi Condensed'; letter-spacing:2px; margin:18px 0 8px; text-transform:uppercase; color:#111; }
.fitbody h4 { font:700 1.02em 'Barlow Semi Condensed'; letter-spacing:1.5px; margin:14px 0 6px; }
.fitbody p { font:400 1em/1.55 'Barlow Semi Condensed'; margin:9px 0; color:#1a1a1a; }
.fitbody p.aside { font-size:0.86em; color:#555; font-style:italic; line-height:1.45; }
.fitbody ul { list-style:none; margin:8px 0; }
.fitbody li { font:400 1em/1.5 'Barlow Semi Condensed'; padding-left:22px; position:relative; margin:7px 0; color:#1a1a1a; }
.fitbody li:before { content:""; position:absolute; left:0; top:0.6em; width:7px; height:7px; background:var(--red); transform:rotate(45deg); }
.fitbody a { color:#7a1414; text-decoration:underline; }
.fitbody .host { font:500 0.72em 'Barlow Semi Condensed'; letter-spacing:1px; color:#777; margin-left:8px; text-decoration:none; }
.fitbody strong { font-weight:700; }

.fitbody table { width:100%; border-collapse:collapse; margin:12px 0; }
.fitbody th { font:700 0.86em 'Barlow Semi Condensed'; letter-spacing:1.4px; text-transform:uppercase; color:#444; border-bottom:1.5px solid #111; padding:8px 10px; }
.fitbody td { font:500 0.95em 'Barlow Semi Condensed'; padding:8px 10px; border-bottom:1px solid #ddd; color:#1a1a1a; }

/* Stands in for the template's "->" marker. Drawn with borders rather than
   set in a glyph: the subset Barlow has no arrow and printed a tofu box. */
.arw { display:inline-block; width:0; height:0; border-left:0.42em solid var(--red); border-top:0.26em solid transparent; border-bottom:0.26em solid transparent; margin-right:0.4em; vertical-align:baseline; }

.agent { position:absolute; left:72px; right:72px; bottom:164px; border-top:1.5px solid #111; padding-top:24px; display:flex; align-items:center; }
.agent .who { margin-left:24px; }
.agent .nm { font:700 30px 'Playfair Display'; }
.agent .nm span { font:400 21px 'Playfair Display'; color:#333; }
.agent .row { font:500 17px 'Barlow Semi Condensed'; letter-spacing:1.4px; margin-top:7px; display:flex; gap:9px; align-items:center; color:#222; }
.agent .row svg { width:15px; height:15px; }
.agent .brandwrap { margin-left:auto; }
.agent .brandwrap img { width:300px; display:block; }

.closing { position:absolute; left:72px; right:72px; bottom:80px; font:400 14px/1.45 'Barlow Semi Condensed'; color:#666; }
.closing strong { color:#111; }

.shot { border-radius:50%; overflow:hidden; flex:0 0 auto; }
.shot.ini { background:#efefef; border:1px solid #ddd; display:flex; align-items:center; justify-content:center; font-family:'Playfair Display'; font-weight:700; color:var(--red); overflow:hidden; }
`;

/**
 * One fit pass per sheet, then the compliance assertions, all settled before
 * __FIT_DONE__ so the PDF renderer waits on a single flag.
 *
 * Each sheet fits its own .fitbody against whatever is pinned below it -- the
 * agent block where there is one, the TREC footer otherwise. Sections vary
 * from a five-bullet list to three long paragraphs, so the pass grows into
 * slack as well as shrinking out of overflow; a size that fits the longest
 * section leaves the shortest floating in a half-empty page.
 */
const FIT = `<script>
(function () {
  function run() {
    var sheets = [].slice.call(document.querySelectorAll(".sheet"));
    var smallest = null;
    var overflowed = false;

    sheets.forEach(function (sheet) {
      var body = sheet.querySelector(".fitbody");
      if (!body) return;
      var floor = sheet.querySelector(".agent") || sheet.querySelector(".trec");
      if (!floor) return;

      var gap = 22;
      var over = function () {
        return body.getBoundingClientRect().bottom > floor.getBoundingClientRect().top - gap;
      };

      var size = 21, steps = 0;
      if (over()) {
        while (over() && size > 13 && steps < 100) {
          size = Math.round((size - 0.5) * 10) / 10;
          body.style.fontSize = size + "px";
          steps++;
        }
      } else {
        while (!over() && size < 28 && steps < 100) {
          size = Math.round((size + 0.5) * 10) / 10;
          body.style.fontSize = size + "px";
          steps++;
        }
        if (over()) {
          size = Math.round((size - 0.5) * 10) / 10;
          body.style.fontSize = size + "px";
        }
      }
      if (over()) overflowed = true;
      if (smallest === null || size < smallest) smallest = size;
    });

    /* Compliance assertions, run after the fit settles because two of the
       three are properties of the rendered page rather than of the markup.
       They are cheap and they run on every single document, which is the
       point: the old market piece was guarded by a proof script nobody ran
       after it was deleted. */
    var fails = [];
    var px = function (el, prop) {
      return parseFloat(window.getComputedStyle(el)[prop || "fontSize"]) || 0;
    };

    sheets.forEach(function (sheet, i) {
      var page = "sheet " + (i + 1);

      // 22 TAC 535.155(a)(1): the broker's name is on every advertisement.
      var broker = sheet.querySelector("[data-broker-name]");
      if (!broker || !broker.textContent.trim()) {
        fails.push(page + ": no broker name");
        return;
      }

      // 535.155(a)(2): broker name at least half the largest contact glyph.
      var biggest = 0;
      [].slice.call(sheet.querySelectorAll("[data-contact]")).forEach(function (el) {
        biggest = Math.max(biggest, px(el));
        [].slice.call(el.querySelectorAll("*")).forEach(function (kid) {
          biggest = Math.max(biggest, px(kid));
        });
      });
      var brokerSize = px(broker);
      if (biggest > 0 && brokerSize < biggest / 2) {
        fails.push(
          page + ": broker name " + brokerSize + "px is under half the largest contact glyph " + biggest + "px"
        );
      }

      // Nothing may sit on top of the compliance footer.
      var trec = sheet.querySelector(".trec");
      var body = sheet.querySelector(".fitbody");
      if (trec && body && body.getBoundingClientRect().bottom > trec.getBoundingClientRect().top) {
        fails.push(page + ": copy overlaps the TREC block");
      }
    });

    window.__FIT_SIZE__ = smallest;
    window.__FIT_OVERFLOW__ = overflowed;
    window.__COMPLIANCE_FAIL__ = fails;
    window.__FIT_DONE__ = true;
  }
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(run);
  else window.addEventListener("load", run);
})();
<\/script>`;

export function masthead(B: Brand, eyebrow: string): string {
  return `<div class="masthead"><div class="eyebrow">${esc(eyebrow)}</div><img src="${B.landscape}"></div>
  <div class="rule"><div class="l"></div><div class="d"></div></div>`;
}

/**
 * The agent block. `data-contact` is what the (a)(2) assertion measures, so
 * anything that carries the agent's contact details must be marked with it.
 */
export function agentBlock(B: Brand, agent: FlyerAgent): string {
  return `<div class="agent">
    ${shot(agent, 132)}
    <div class="who">
      <div class="nm" data-contact data-agent-name>${esc(agent.name)}${
        agent.titlePretty ? ` &nbsp;<span>| &nbsp;${esc(agent.titlePretty)}</span>` : ""
      }</div>
      <div class="row" data-contact>${IC.phone}${esc(agent.phone)}</div>
      <div class="row" data-contact>${IC.mail}${esc(agent.email.toLowerCase())}</div>
      <div class="row" data-contact>${IC.globe}www.lesliecainrealty.com</div>
    </div>
    <div class="brandwrap"><img src="${B.landscape}"></div>
  </div>`;
}

/** Wrap a list of built sheets into a print-ready document. */
export function sheetDocument(sheets: string[], extraCss = ""): string {
  return `<!doctype html><html><head><meta charset="utf-8"><style>${fontFaceCss()}${SHARED_CSS}
${SHEET_CSS}${CARDS_CSS}${extraCss}</style></head><body>
${sheets.join("\n")}
${FIT}</body></html>`;
}

export { TREC, brandAssets };
