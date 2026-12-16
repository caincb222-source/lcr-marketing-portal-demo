import "server-only";
import type { Browser } from "playwright-core";
import { brandAssets, fontFaceCss } from "@/lib/flyers/assets";
import { IC, SHARED_CSS, TREC, shot } from "@/lib/flyers/layouts";
import { withBrowser } from "@/lib/flyers/render";
import type { FlyerData } from "@/lib/flyers/types";

/**
 * Social pack - three canvases off one listing.
 *
 *   square  1080 x 1080  feed post (Instagram, Facebook)
 *   story   1080 x 1920  Instagram / Facebook story
 *   og      1200 x  630  link preview card
 *
 * Each is an advertisement in its own right, so each carries the TREC footer.
 * The markup for that footer is the same TREC constant the flyers and the
 * brochure use; only the type sizes change per canvas, because the
 * 22 TAC 535.155(a)(2) half-size test is measured against the largest contact
 * element on THAT piece. Measured ratios are ~0.74 on all three.
 *
 * Composed rather than folded into render.ts: the PNG path there is live and
 * fixed to the 1275 x 1650 flyer viewport, and these need three different ones.
 * Same reasoning as pdf.ts.
 */

export type SocialCanvas = "square" | "story" | "og";

export const SOCIAL_SIZES: Record<SocialCanvas, { width: number; height: number }> = {
  square: { width: 1080, height: 1080 },
  story: { width: 1080, height: 1920 },
  og: { width: 1200, height: 630 },
};

export type SocialData = FlyerData & {
  /** Uppercase occasion label, e.g. "JUST LISTED". */
  occasion: string;
  /** Two or three lines. NOT the full remarks - that is what the brochure is for. */
  summary?: string;
};

function esc(value: string): string {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function escAttr(value: string): string {
  return String(value).replace(/&/g, "&amp;").replace(/"/g, "&quot;");
}

/** First sentence of the remarks, used when no summary was supplied. */
function firstSentence(text: string): string {
  const match = text.match(/^[\s\S]*?[.!?](?=\s|$)/);
  return (match ? match[0] : text).trim();
}

/** Base layer shared by all three canvases. */
const base = (width: number, height: number): string => `${fontFaceCss()}${SHARED_CSS}
html,body { width:${width}px; height:${height}px; }
.canvas { position:relative; width:${width}px; height:${height}px; overflow:hidden; background:#fff; }
.shot { border-radius:50%; overflow:hidden; flex:0 0 auto; }
.shot.ini { background:#efefef; border:1px solid #ddd; display:flex; align-items:center; justify-content:center; font-family:'Playfair Display'; font-weight:700; color:var(--red); overflow:hidden; }

/* Occasion label. Barlow Semi Condensed, same as every other uppercase label
   in the system. */
.tag { display:inline-flex; align-items:center; justify-content:center; background:var(--red); color:#fff;
       font-family:'Barlow Semi Condensed'; font-weight:700; }

.cityrule { display:flex; align-items:center; justify-content:center; gap:14px; }
.cityrule .d { background:var(--red); transform:rotate(45deg); flex:0 0 auto; }
.stats { display:flex; justify-content:center; flex-wrap:wrap; }
.stat { display:flex; align-items:center; }
.stat span { white-space:nowrap; }
.badge { position:absolute; background:#000; color:#fff; font-family:'Playfair Display'; font-weight:700; }
.badge .was { display:block; font-family:'Barlow Semi Condensed'; font-weight:400; color:#ddd; text-decoration:line-through; }

/* The summary sits in a fixed box so it can never crowd what is under it; the
   fit script shrinks the type until it clears. */
.sum { position:absolute; display:flex; align-items:center; justify-content:center; text-align:center; color:#333; }
.sum p { overflow:hidden; }

/* Agent block: name over phone, monogram opposite. */
.agent { position:absolute; border-top:1.5px solid #111; display:flex; align-items:center; }
.agent .who { display:flex; flex-direction:column; }
.agent .nm { font-family:'Playfair Display'; font-weight:700; }
.agent .nm span { font-weight:400; color:#444; }
.agent .ph2 { font-family:'Barlow Semi Condensed'; font-weight:600; }
.agent .mono { margin-left:auto; display:block; }
`;

/** Address width-fit, then summary height-fit. One __FIT_DONE__ for the renderer. */
const FIT = `<script>
(function () {
  function run() {
    var addr = document.querySelector(".fit-addr");
    if (addr) {
      var asize = parseFloat(getComputedStyle(addr).fontSize);
      var afloor = Math.round(asize * 0.55), asteps = 0;
      while (addr.scrollWidth > addr.clientWidth && asize > afloor && asteps < 140) {
        asize -= 1;
        addr.style.fontSize = asize + "px";
        asteps++;
      }
      window.__FIT_ADDR__ = asize;
      window.__FIT_ADDR_OVERFLOW__ = addr.scrollWidth > addr.clientWidth;
    }
    var sum = document.querySelector(".fit-sum");
    if (sum) {
      var ssize = parseFloat(getComputedStyle(sum).fontSize);
      var sfloor = Math.round(ssize * 0.62), ssteps = 0;
      while (sum.scrollHeight > sum.clientHeight + 1 && ssize > sfloor && ssteps < 140) {
        ssize -= 0.5;
        sum.style.fontSize = ssize + "px";
        ssteps++;
      }
      window.__FIT_SIZE__ = ssize;
      window.__FIT_STEPS__ = ssteps;
      window.__FIT_OVERFLOW__ = sum.scrollHeight > sum.clientHeight + 1;
    } else {
      window.__FIT_SIZE__ = null;
      window.__FIT_STEPS__ = 0;
      window.__FIT_OVERFLOW__ = false;
    }
    window.__FIT_DONE__ = true;
  }
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(run);
  else window.addEventListener("load", run);
})();
<\/script>`;

const badgeEl = (d: SocialData): string =>
  d.badge_sub
    ? `<div class="badge">${esc(d.badge)}<span class="was">${esc(d.badge_sub)}</span></div>`
    : `<div class="badge">${esc(d.badge)}</div>`;

const statsEl = (d: SocialData): string =>
  `<div class="stats">${d.stats
    .map((s) => `<div class="stat">${IC[s[0]]}<span>${esc(s[1])}</span></div>`)
    .join("")}</div>`;

const agentEl = (d: SocialData, shotSize: number, monoWidth: number): string => {
  const B = brandAssets();
  return `<div class="agent">
    ${shot(d.agent, shotSize)}
    <div class="who">
      <div class="nm" data-contact data-agent-name>${esc(d.agent.name)}${
        d.agent.titlePretty ? ` <span>| ${esc(d.agent.titlePretty)}</span>` : ""
      }</div>
      <div class="ph2" data-contact>${esc(d.agent.phone)}</div>
    </div>
    <img class="mono" src="${escAttr(B.monogram)}" style="width:${monoWidth}px">
  </div>`;
};

const doc = (width: number, height: number, css: string, body: string): string =>
  `<!doctype html><html><head><meta charset="utf-8"><style>${base(width, height)}${css}</style></head><body>
<div class="canvas">${body}</div>
${FIT}</body></html>`;

/* ---------------- 1080 x 1080 feed post ---------------- */

const SQUARE_CSS = `
.sq-hero { height:560px; position:relative; }
.sq-hero::after { content:""; position:absolute; left:0; right:0; bottom:0; height:52%;
  background:linear-gradient(180deg, rgba(0,0,0,0) 0%, rgba(0,0,0,.45) 100%); }
.sq-lockup { position:absolute; left:44px; bottom:40px; z-index:2; color:#fff;
  text-shadow:0 3px 20px rgba(0,0,0,.6), 0 1px 5px rgba(0,0,0,.4); }
.sq-lockup .s1 { display:block; font:400 104px/0.9 'Great Vibes'; color:var(--red);
  text-shadow:0 0 12px rgba(255,255,255,.95), 0 0 26px rgba(255,255,255,.7), 0 1px 7px rgba(255,255,255,.5); }
.sq-lockup .s2 { display:block; font:700 42px/1 'Playfair Display'; letter-spacing:9px; margin:6px 0 0 10px; }
.badge { z-index:2; }
.badge { right:44px; bottom:44px; font-size:44px; padding:14px 32px 16px; letter-spacing:1px; }
.badge .was { font-size:18px; letter-spacing:1.5px; margin-top:4px; }
.sq-body { padding:30px 60px 0; text-align:center; }
.sq-body h1 { font:700 50px/1.06 'Playfair Display'; letter-spacing:2px; white-space:nowrap; }
.cityrule { margin-top:14px; }
.cityrule .d { width:8px; height:8px; }
.sq-body .city { font:500 21px 'Barlow Semi Condensed'; letter-spacing:5px; color:#222; }
.stats { gap:44px; margin-top:22px; }
.stat { gap:10px; }
.stat svg { width:27px; height:27px; }
.stat span { font:600 20px 'Barlow Semi Condensed'; letter-spacing:2px; }
.sum { left:104px; right:104px; top:752px; bottom:212px; }
.sum p { font:400 22px/1.5 'Barlow Semi Condensed'; letter-spacing:0.4px; }
.agent { left:60px; right:60px; bottom:96px; padding-top:20px; gap:18px; }
.agent .nm { font-size:27px; }
.agent .nm span { font-size:18px; }
.agent .ph2 { font-size:21px; letter-spacing:1.5px; margin-top:3px; }
.trec { bottom:14px; }
.trec-broker { font-size:20px; letter-spacing:2px; }
.trec-fine { font-size:11.5px; letter-spacing:1.3px; }
.eho { width:13px; height:13px; }
`;

/* ---------------- 1080 x 1920 story ---------------- */

const STORY_CSS = `
.st-photo { position:absolute; inset:0 0 900px 0; }
.st-photo::after { content:""; position:absolute; left:0; right:0; bottom:0; height:46%;
  background:linear-gradient(180deg, rgba(0,0,0,0) 0%, rgba(0,0,0,.48) 100%); }
.st-lockup { position:absolute; left:64px; top:604px; z-index:2; color:#fff;
  text-shadow:0 4px 28px rgba(0,0,0,.6), 0 1px 6px rgba(0,0,0,.4); }
.st-lockup .s1 { display:block; font:400 168px/0.9 'Great Vibes'; color:var(--red);
  text-shadow:0 0 16px rgba(255,255,255,.95), 0 0 36px rgba(255,255,255,.7), 0 2px 10px rgba(255,255,255,.5); }
.st-lockup .s2 { display:block; font:700 66px/1 'Playfair Display'; letter-spacing:13px; margin:10px 0 0 14px; }
.badge { z-index:2; }
.badge { right:56px; bottom:56px; font-size:56px; padding:18px 40px 20px; letter-spacing:1px; }
.badge .was { font-size:22px; letter-spacing:2px; margin-top:6px; }
.st-panel { position:absolute; left:0; right:0; top:1020px; bottom:0; background:#fff; padding:46px 64px 0; text-align:center; }
.st-panel h1 { font:700 74px/1.04 'Playfair Display'; letter-spacing:2px; white-space:nowrap; }
.cityrule { margin-top:18px; }
.cityrule .d { width:10px; height:10px; }
.st-panel .city { font:500 26px 'Barlow Semi Condensed'; letter-spacing:6px; color:#222; }
.sum { left:96px; right:96px; top:1240px; bottom:520px; }
.sum p { font:400 28px/1.58 'Barlow Semi Condensed'; letter-spacing:0.4px; }
.stats { position:absolute; left:64px; right:64px; bottom:466px; gap:56px; }
.stat { gap:13px; }
.stat svg { width:38px; height:38px; }
.stat span { font:600 27px 'Barlow Semi Condensed'; letter-spacing:2px; }
.agent { left:64px; right:64px; bottom:332px; padding-top:22px; gap:22px; }
.agent .nm { font-size:33px; }
.agent .nm span { font-size:22px; }
.agent .ph2 { font-size:26px; letter-spacing:1.5px; margin-top:4px; }
/* Instagram paints its own reply bar over roughly the bottom 250px of a story.
   A disclosure sitting under it is a disclosure that is missing, so the whole
   stack finishes above y=1670 and the band below is left empty on purpose. */
.trec { bottom:auto; top:1626px; }
.trec-broker { font-size:24px; letter-spacing:2.4px; }
.trec-fine { font-size:13px; letter-spacing:1.4px; }
.eho { width:15px; height:15px; }
`;

/* ---------------- 1200 x 630 link card ---------------- */

const OG_CSS = `
.og-photo { position:absolute; left:0; top:0; bottom:0; width:660px; }
.og-photo::after { content:""; position:absolute; left:0; right:0; top:0; height:52%;
  background:linear-gradient(0deg, rgba(0,0,0,0) 0%, rgba(0,0,0,.42) 100%); }
.og-lockup { position:absolute; left:32px; top:26px; z-index:2; color:#fff;
  text-shadow:0 2px 16px rgba(0,0,0,.6), 0 1px 4px rgba(0,0,0,.4); }
.og-lockup .s1 { display:block; font:400 84px/0.9 'Great Vibes'; color:var(--red);
  text-shadow:0 0 10px rgba(255,255,255,.95), 0 0 22px rgba(255,255,255,.7), 0 1px 6px rgba(255,255,255,.5); }
.og-lockup .s2 { display:block; font:700 33px/1 'Playfair Display'; letter-spacing:7px; margin:5px 0 0 8px; }
.badge { left:32px; bottom:32px; right:auto; font-size:34px; padding:11px 24px 13px; }
.badge .was { font-size:15px; letter-spacing:1.2px; margin-top:3px; }
.og-body { position:absolute; left:660px; right:0; top:0; bottom:0; padding:44px 40px 0; text-align:center; }
.og-body h1 { font:700 34px/1.12 'Playfair Display'; letter-spacing:1.5px; white-space:nowrap; }
.cityrule { margin-top:13px; }
.cityrule .d { width:7px; height:7px; }
.og-body .city { font:500 16px 'Barlow Semi Condensed'; letter-spacing:4px; color:#222; }
.sum { left:696px; right:36px; top:158px; bottom:212px; }
.sum p { font:400 17px/1.5 'Barlow Semi Condensed'; letter-spacing:0.3px; }
.stats { position:absolute; left:672px; right:36px; bottom:150px; gap:10px 24px; }
.stat { gap:8px; }
.stat svg { width:22px; height:22px; }
.stat span { font:600 16px 'Barlow Semi Condensed'; letter-spacing:1.4px; }
.agent { left:696px; right:36px; bottom:66px; padding-top:14px; gap:12px; }
.agent .nm { font-size:20px; line-height:1.1; }
.agent .nm span { font-size:14px; }
.agent .ph2 { font-size:15px; letter-spacing:1px; margin-top:2px; }
.trec { left:660px; bottom:10px; }
.trec-broker { font-size:14px; letter-spacing:1.4px; }
.trec-fine { font-size:9px; letter-spacing:1px; }
.eho { width:11px; height:11px; }
`;

/** Builds one social canvas. */

/**
 * Two-part occasion for the story lockup. The fulfillment path passes the
 * same script pair the flyers print ("Just" + "LISTED"); the fallback splits
 * a plain occasion string so a bare label still renders sensibly.
 */
function occasionPair(d: SocialData): [string, string] {
  if (d.script && d.script.length === 2) return [d.script[0], d.script[1]];
  const words = String(d.occasion || "").trim().split(/\s+/);
  if (words.length < 2) return [words[0] ?? "", ""];
  const first = words[0][0] + words[0].slice(1).toLowerCase();
  return [first, words.slice(1).join(" ")];
}

export function renderSocialHtml(canvas: SocialCanvas, d: SocialData): string {
  const { width, height } = SOCIAL_SIZES[canvas];
  const summary = d.summary?.trim() || firstSentence(d.desc);
  const head = `<h1 class="fit-addr">${esc(d.addr.toUpperCase())}</h1>
    <div class="cityrule"><div class="d"></div><div class="city">${esc(
      d.csz.toUpperCase(),
    )}</div><div class="d"></div></div>`;
  const sum = `<div class="sum"><p class="fit-sum">${esc(summary)}</p></div>`;
  const photo = `<img class="ph" src="${escAttr(d.photos[0])}">`;
  // Occasion lockup: the flyers' Great Vibes + Playfair pairing, scaled per
  // canvas, big enough to read as "what this is" before anything else.
  const pair = occasionPair(d);
  const lockup = (cls: string) =>
    `<div class="${cls}"><span class="s1">${esc(pair[0])}</span>${
      pair[1] ? `<span class="s2">${esc(pair[1].toUpperCase())}</span>` : ""
    }</div>`;

  if (canvas === "square") {
    return doc(
      width,
      height,
      SQUARE_CSS,
      `
  <div class="sq-hero">${photo}${lockup("sq-lockup")}${badgeEl(d)}</div>
  <div class="sq-body">${head}
    ${statsEl(d)}
  </div>
  ${sum}
  ${agentEl(d, 66, 118)}
  ${TREC}`,
    );
  }

  if (canvas === "story") {
    return doc(
      width,
      height,
      STORY_CSS,
      `
  <div class="st-photo">${photo}${lockup("st-lockup")}${badgeEl(d)}</div>
  <div class="st-panel">${head}
  </div>
  ${sum}
  ${statsEl(d)}
  ${agentEl(d, 80, 150)}
  ${TREC}`,
    );
  }

  return doc(
    width,
    height,
    OG_CSS,
    `
  <div class="og-photo">${photo}${lockup("og-lockup")}${badgeEl(d)}</div>
  <div class="og-body">${head}
  </div>
  ${sum}
  ${statsEl(d)}
  ${agentEl(d, 42, 84)}
  ${TREC}`,
  );
}

export type SocialResult = {
  png: Buffer;
  /** Photo URLs the page could not load. Non-empty means a broken image. */
  failedResources: string[];
  /** Font size the summary auto-fit settled on. */
  fitSize: number | null;
  /** True when the summary could not be made to fit even at the floor size. */
  fitOverflow: boolean;
  ms: number;
};

/**
 * Renders one social canvas to a PNG at its exact pixel size.
 *
 * Pass an existing browser to render all three without paying the cold launch
 * three times.
 */
export async function renderSocialPng(
  canvas: SocialCanvas,
  data: SocialData,
  browser?: Browser,
): Promise<SocialResult> {
  if (!browser) {
    return await withBrowser((launched) => renderSocialPng(canvas, data, launched));
  }

  const started = Date.now();
  const { width, height } = SOCIAL_SIZES[canvas];
  const html = renderSocialHtml(canvas, data);
  const failedResources: string[] = [];

  const context = await browser.newContext({
    viewport: { width, height },
    deviceScaleFactor: 1,
  });

  try {
    const page = await context.newPage();
    page.on("requestfailed", (request) => {
      failedResources.push(request.url());
    });

    await page.setContent(html, { waitUntil: "networkidle", timeout: 60_000 });
    await page.evaluate(() => document.fonts.ready);

    await page
      .waitForFunction(
        () => (window as unknown as { __FIT_DONE__?: boolean }).__FIT_DONE__ === true,
        null,
        { timeout: 15_000 },
      )
      .catch(() => undefined);

    const fit = await page.evaluate(() => {
      const w = window as unknown as {
        __FIT_SIZE__?: number | null;
        __FIT_OVERFLOW__?: boolean;
      };
      return { size: w.__FIT_SIZE__ ?? null, overflow: w.__FIT_OVERFLOW__ === true };
    });

    const png = await page.screenshot({ type: "png" });

    return {
      png: Buffer.from(png),
      failedResources,
      fitSize: fit.size,
      fitOverflow: fit.overflow,
      ms: Date.now() - started,
    };
  } finally {
    await context.close();
  }
}
