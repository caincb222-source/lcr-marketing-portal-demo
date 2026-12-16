import "server-only";
import { brandAssets, fontFaceCss } from "@/lib/flyers/assets";
import type { FlyerAgent, FlyerData, IconKey, IconLabel } from "@/lib/flyers/types";

/**
 * Faithful port of portal-phase2/render-reference/gen.js.
 *
 * All 15 service x variant combinations were approved as-is, so the CSS and
 * markup below are transcribed rather than rewritten. Only three things
 * changed, none of them visual:
 *
 *   1. shared.css is inlined instead of <link>-ed (no file server at render).
 *   2. assets/*.png became data URIs (see assets.ts).
 *   3. Interpolated values are HTML-escaped. The reference authored its own
 *      data; this version renders agent- and MLS-supplied text, and an
 *      unescaped "&" or "<" in a listing description would corrupt the page.
 *      Escaping changes the markup, never the glyphs that get printed.
 */

/** Escapes text destined for HTML content. Visible characters are unchanged. */
function esc(value: string): string {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/** Escapes a URL for an attribute. */
function escAttr(value: string): string {
  return String(value ?? "").replace(/&/g, "&amp;").replace(/"/g, "&quot;");
}

export const IC: Record<IconKey, string> = {
  bed: '<svg viewBox="0 0 24 24" fill="none" stroke="#111" stroke-width="1.5"><path d="M2 11h20v7M2 8v10M2 15h20M6.5 11V9.5A1.5 1.5 0 0 1 8 8h2.5a1.5 1.5 0 0 1 1.5 1.5V11"/></svg>',
  bath: '<svg viewBox="0 0 24 24" fill="none" stroke="#111" stroke-width="1.5"><path d="M3 12h18v2a5 5 0 0 1-5 5H8a5 5 0 0 1-5-5v-2ZM6 12V5a2 2 0 0 1 4 0M7 20l-1 2M17 20l1 2"/></svg>',
  home: '<svg viewBox="0 0 24 24" fill="none" stroke="#111" stroke-width="1.5"><path d="M3 21V9l9-6 9 6v12H3ZM9 21v-6h6v6"/></svg>',
  tree: '<svg viewBox="0 0 24 24" fill="none" stroke="#111" stroke-width="1.4"><path d="M12 2 7 9h2.2L5 15h3.4L4 21h16l-4.4-6H19l-4.2-6H17L12 2Z"/><path d="M12 21v2"/></svg>',
  tag: '<svg viewBox="0 0 24 24" fill="none" stroke="#111" stroke-width="1.5"><path d="M12 2H2v10l9.3 9.3a2 2 0 0 0 2.8 0l7.2-7.2a2 2 0 0 0 0-2.8L12 2Z"/><circle cx="7.5" cy="7.5" r="1.5"/></svg>',
  cal: '<svg viewBox="0 0 24 24" fill="none" stroke="#111" stroke-width="1.5"><rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/></svg>',
  key: '<svg viewBox="0 0 24 24" fill="none" stroke="#111" stroke-width="1.5"><circle cx="7.5" cy="15.5" r="4.5"/><path d="m11 12 10-10M16 7l3 3"/></svg>',
  phone: '<svg viewBox="0 0 24 24" fill="none" stroke="#111" stroke-width="2"><path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3 19.5 19.5 0 0 1-6-6 19.8 19.8 0 0 1-3-8.7A2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1 1 .4 2 .7 2.8a2 2 0 0 1-.5 2.1L8.1 9.9a16 16 0 0 0 6 6l1.3-1.2a2 2 0 0 1 2.1-.5c.9.3 1.9.6 2.9.7a2 2 0 0 1 1.6 2Z"/></svg>',
  mail: '<svg viewBox="0 0 24 24" fill="none" stroke="#111" stroke-width="2"><rect x="2" y="4" width="20" height="16" rx="2"/><path d="m22 7-10 6L2 7"/></svg>',
  globe: '<svg viewBox="0 0 24 24" fill="none" stroke="#111" stroke-width="2"><circle cx="12" cy="12" r="10"/><path d="M2 12h20M12 2a15 15 0 0 1 0 20 15 15 0 0 1 0-20Z"/></svg>',
};

/**
 * Compliance footer. Byte-for-byte from the reference — the TREC broker line
 * and Equal Housing mark are not ours to reword.
 */
export const TREC = `<div class="trec">
  <div class="trec-broker" data-broker-name>LESLIE CAIN REALTY</div>
  <div class="trec-fine">
    <svg class="eho" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="#444" stroke-width="1.8"><path d="M3 21V10l9-7 9 7v11H3Z"/><path d="M8 13h8M8 17h8"/></svg>
    <span>BROKER: LESLIE CAIN &nbsp;·&nbsp; LESLIECAINREALTY.COM &nbsp;·&nbsp; EQUAL HOUSING OPPORTUNITY</span>
  </div>
</div>`;

const LOCKUP_CSS = `
.lockup { display:flex; align-items:center; width:var(--lw); }
.lk-mono { width:calc(var(--lw)*0.32); }
.lk-rule { width:3px; height:calc(var(--lw)*0.17); background:var(--red); margin:0 calc(var(--lw)*0.03); }
.lk-col { display:flex; flex-direction:column; }
.lk-name { width:calc(var(--lw)*0.58); }
.lk-tag { font:600 calc(var(--lw)*0.048)/1 'Barlow Semi Condensed'; color:#7a1414; margin-top:calc(var(--lw)*0.022); letter-spacing:0.5px; }
`;

/** shared.css minus its @font-face block, which assets.ts now supplies. */
export const SHARED_CSS = `
:root { --red:#8A1717; --black:#111111; }
* { margin:0; padding:0; box-sizing:border-box; }
html,body { width:1275px; height:1650px; background:#fff; color:var(--black); font-family:'Barlow Semi Condensed',sans-serif; -webkit-font-smoothing:antialiased; }
.page { position:relative; width:1275px; height:1650px; overflow:hidden; background:#fff; }
img.ph { width:100%; height:100%; object-fit:cover; display:block; }
.eho { display:inline-block; vertical-align:middle; }
.trec { position:absolute; left:0; right:0; bottom:0; display:flex; flex-direction:column; align-items:center; gap:5px; padding:10px 0 12px; }
/* TREC 22 TAC 535.155(a)(2): broker name >= half the largest contact info.
   Largest contact element across the three layouts is the agent NAME at 54px
   (v1 Editorial), so 28px clears every template. Do not reduce. */
.trec-broker { font:700 28px/1 'Barlow Semi Condensed'; letter-spacing:3px; color:#111; }
.trec-fine { display:flex; align-items:center; gap:10px; font:500 13.5px/1 'Barlow Semi Condensed'; letter-spacing:1.6px; color:#444; }
`;

export const shot = (a: FlyerAgent, size: number): string =>
  a.headshot
    ? `<div class="shot" style="width:${size}px;height:${size}px"><img class="ph" src="${escAttr(a.headshot)}"></div>`
    : `<div class="shot ini" style="width:${size}px;height:${size}px;font-size:${Math.round(size * 0.38)}px">${esc(a.initials)}</div>`;

const head = (extra: string): string =>
  `<!doctype html><html><head><meta charset="utf-8"><style>${fontFaceCss()}${SHARED_CSS}
.shot { border-radius:50%; overflow:hidden; flex:0 0 auto; }
.shot.ini { background:#efefef; border:1px solid #ddd; display:flex; align-items:center; justify-content:center; font-family:'Playfair Display'; font-weight:700; color:var(--red); overflow:hidden; }
${LOCKUP_CSS}${extra}</style></head><body><div class="page">`;

/* Layout integrity: shrink the one variable text block until the flowed
   content clears the absolutely-positioned bottom block. Self-detecting, so
   one script serves all three layouts. Sets window.__FIT_OVERFLOW__ when the
   copy still will not fit at the floor size. */
const FIT = `<script>
(function () {
  function run() {
    var c = document.querySelector(".statbar")
      ? { region: ".cols",  floor: ".statbar", text: ".details p", start: 21,   min: 15 }
      : document.querySelector(".bottom")
      ? { region: ".chips", floor: ".bottom",  text: ".desc",      start: 19.5, min: 14 }
      : document.querySelector(".foot")
      ? { region: ".grid",  floor: ".foot",    text: ".lists li",  start: 21,   min: 15 }
      : null;
    if (!c) { window.__FIT_DONE__ = true; return; }
    var region = document.querySelector(c.region);
    var floor = document.querySelector(c.floor);
    var nodes = [].slice.call(document.querySelectorAll(c.text));
    if (!region || !floor || !nodes.length) { window.__FIT_DONE__ = true; return; }
    var gap = 12;
    var over = function () {
      return region.getBoundingClientRect().bottom > floor.getBoundingClientRect().top - gap;
    };
    var size = c.start, steps = 0;
    while (over() && size > c.min && steps < 80) {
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

const foot = `${TREC}</div>${FIT}</body></html>`;

const iconRow = (entries: IconLabel[], wrap: (icon: string, label: string) => string): string =>
  entries.map(([icon, label]) => wrap(IC[icon] ?? "", esc(label))).join("");

/* ============ V1 — Editorial ============ */
function v1(d: FlyerData): string {
  const B = brandAssets();
  const badge = d.badge_sub
    ? `<div class="price">${esc(d.badge)}<div class="was">${esc(d.badge_sub)}</div></div>`
    : `<div class="price">${esc(d.badge)}</div>`;
  const evt = d.event ? `<div class="evt">${esc(d.event)}</div>` : "";
  return (
    head(`
.topbar { height:64px; display:flex; align-items:center; justify-content:center; font:600 21px 'Barlow Semi Condensed'; letter-spacing:7px; }
.wrap { padding:0 44px; }
.hero { position:relative; height:${d.event ? 535 : 560}px; }
.price { position:absolute; right:0; bottom:64px; background:#000; color:#fff; font:700 42px 'Playfair Display'; padding:16px 36px 18px; letter-spacing:2px; text-align:center; }
.price .was { font:400 19px 'Barlow Semi Condensed'; letter-spacing:2px; color:#ddd; text-decoration:line-through; margin-top:6px; }
.row2 { display:flex; gap:22px; margin-top:22px; height:${d.event ? 275 : 295}px; }
.row2 > div { flex:1; }
.jl { display:flex; justify-content:center; align-items:flex-start; height:${d.event ? 150 : 172}px; margin-top:4px; }
.jl .just { font:400 188px/1 'Great Vibes'; color:var(--red); margin-right:-48px; transform:translateY(-86px); position:relative; z-index:2; }
.jl .listed { font:400 82px/1 'Playfair Display'; letter-spacing:22px; margin-top:52px; }
.evt { text-align:center; font:600 27px 'Barlow Semi Condensed'; letter-spacing:6px; color:var(--red); margin:-4px 0 10px; }
.cols { display:flex; margin-top:6px; }
.agent { width:400px; display:flex; flex-direction:column; align-items:center; text-align:center; padding-top:4px; }
.agent .shot { border:1px solid #ddd; }
.agent .name { font:400 54px/1 'Great Vibes'; margin:14px 0 12px; }
.agent .line { font:500 16.5px 'Barlow Semi Condensed'; letter-spacing:2.5px; color:#222; margin:5px 0; display:flex; align-items:center; gap:9px; }
.agent .line svg { width:15px; height:15px; }
.vdiv { width:1px; background:#cfcfcf; margin:8px 34px 8px 20px; }
.details { flex:1; padding-right:6px; display:flex; flex-direction:column; justify-content:center; }
.details h3 { font:400 31px 'Playfair Display'; letter-spacing:6px; margin:0 0 16px; text-align:center; }
.details p { font:400 21px/1.5 'Barlow Semi Condensed'; text-align:justify; color:#1a1a1a; }
.statbar { position:absolute; left:44px; right:44px; bottom:80px; border-top:1.5px solid #111; padding-top:22px; }
.stats { display:flex; justify-content:center; gap:80px; }
.stat { display:flex; align-items:center; gap:12px; }
.stat svg { width:34px; height:34px; }
.stat span { font:600 20px 'Barlow Semi Condensed'; letter-spacing:2.5px; }
.brand { position:absolute; right:0; top:-2px; }
.brand img { width:300px; display:block; }`) +
    `
  <div class="topbar">${esc(d.addr.toUpperCase())}, ${esc(d.csz.toUpperCase())}</div>
  <div class="wrap">
    <div class="hero"><img class="ph" src="${escAttr(d.photos[0])}">${badge}</div>
    <div class="row2"><div><img class="ph" src="${escAttr(d.photos[1])}"></div><div><img class="ph" src="${escAttr(d.photos[2])}"></div></div>
    <div class="jl"><span class="just">${esc(d.script[0])}</span><span class="listed">${esc(d.script[1])}</span></div>
    ${evt}
    <div class="cols">
      <div class="agent">
        ${shot(d.agent, 185)}
        <div class="name" data-contact data-agent-name>${esc(d.agent.name)}</div>
        <div class="line" data-contact>${IC.phone}${esc(d.agent.phone)}</div>
        <div class="line" data-contact>${IC.mail}${esc(d.agent.email.toUpperCase())}</div>
        <div class="line" data-contact>${IC.globe}LESLIECAINREALTY.COM</div>
      </div>
      <div class="vdiv"></div>
      <div class="details"><h3>${esc(d.h3 || "HOUSE DETAILS")}</h3><p>${esc(d.desc)}</p></div>
    </div>
  </div>
  <div class="statbar">
    <div class="stats">${iconRow(d.stats, (icon, label) => `<div class="stat">${icon}<span>${label}</span></div>`)}</div>
    <div class="brand"><img src="${B.landscape}"></div>
  </div>` +
    foot
  );
}

/* ============ V2 — Classic ============ */
function v2(d: FlyerData): string {
  const B = brandAssets();
  const priceLine = d.v2_price_sub
    ? `<div class="price">${esc(d.v2_price)}<span class="was">${esc(d.v2_price_sub)}</span></div>`
    : `<div class="price">${esc(d.v2_price)}</div>`;
  const evt = d.event ? `<div class="evt2">${esc(d.event)}</div>` : "";
  return (
    head(`
.top { height:58px; display:flex; align-items:center; justify-content:center; font:400 20px 'Playfair Display'; letter-spacing:3.5px; border-bottom:1px solid #111; }
.hero { height:${d.event ? 520 : 545}px; }
.band { text-align:center; padding:32px 0 4px; }
.band h1 { font:700 98px/1 'Playfair Display'; letter-spacing:6px; }
.band h1 .r { color:var(--red); }
.band .price { font:400 44px 'Playfair Display'; margin-top:10px; letter-spacing:3px; }
.band .price .was { font:400 24px 'Barlow Semi Condensed'; color:#666; text-decoration:line-through; margin-left:18px; letter-spacing:1px; }
.evt2 { text-align:center; font:600 26px 'Barlow Semi Condensed'; letter-spacing:5px; color:var(--red); margin-top:12px; }
.desc { max-width:900px; margin:20px auto 0; text-align:center; font:400 19.5px/1.55 'Barlow Semi Condensed'; color:#1a1a1a; }
.strip { display:flex; gap:18px; padding:28px 40px 0; height:${d.event ? 260 : 275}px; }
.strip > div { flex:1; }
.chips { display:flex; justify-content:center; gap:26px; padding:18px 40px 0; }
.chip { text-align:center; width:250px; }
.chip svg { width:44px; height:44px; }
.chip .lbl { margin-top:10px; background:#efefef; font:600 17px 'Barlow Semi Condensed'; letter-spacing:1.5px; padding:9px 0; }
.bottom { position:absolute; left:40px; right:40px; bottom:86px; display:flex; align-items:center; border-top:1px solid #111; padding-top:24px; }
.who { margin-left:26px; }
.who .nm { font:700 30px 'Playfair Display'; }
.who .nm span { font:400 22px 'Playfair Display'; color:#333; }
.who .row { font:500 17px 'Barlow Semi Condensed'; letter-spacing:1.5px; margin-top:8px; display:flex; gap:9px; align-items:center; color:#222; }
.who .row svg { width:15px; height:15px; }
.brandwrap { margin-left:auto; }`) +
    `
  <div class="top">${esc(d.addr)} &nbsp;·&nbsp; ${esc(d.csz)}</div>
  <div class="hero"><img class="ph" src="${escAttr(d.photos[0])}"></div>
  <div class="band"><h1>${esc(d.h1[0])} <span class="r">${esc(d.h1[1])}</span></h1>${priceLine}${evt}</div>
  <p class="desc">${esc(d.desc)}</p>
  <div class="strip"><div><img class="ph" src="${escAttr(d.photos[1])}"></div><div><img class="ph" src="${escAttr(d.photos[2])}"></div></div>
  <div class="chips">${iconRow(d.chips, (icon, label) => `<div class="chip">${icon}<div class="lbl">${label}</div></div>`)}</div>
  <div class="bottom">
    ${shot(d.agent, 150)}
    <div class="who">
      <div class="nm" data-contact data-agent-name>${esc(d.agent.name)} ${d.agent.title ? `&nbsp;<span>| &nbsp;${esc(d.agent.titlePretty || d.agent.title)}</span>` : ""}</div>
      <div class="row" data-contact>${IC.phone}${esc(d.agent.phone)}</div>
      <div class="row" data-contact>${IC.mail}${esc(d.agent.email.toLowerCase())}</div>
      <div class="row" data-contact>${IC.globe}www.lesliecainrealty.com</div>
    </div>
    <div class="brandwrap"><img src="${B.lockup}" style="width:380px;display:block"></div>
  </div>` +
    foot
  );
}

/* ============ V3 — Banner ============ */
function v3(d: FlyerData): string {
  const B = brandAssets();
  return (
    head(`
.hdr { display:flex; align-items:center; padding:38px 48px 24px; }
.hdr .t1 { font:700 76px/1 'Playfair Display'; letter-spacing:2px; }
.hdr .t2 { font:600 30px 'Barlow Semi Condensed'; letter-spacing:9px; margin-top:8px; color:#111; }
.hdr img { margin-left:auto; width:230px; }
.banner { background:var(--red); color:#fff; text-align:center; font:700 33px 'Barlow Semi Condensed'; letter-spacing:2.5px; padding:16px 0; }
.grid { display:flex; gap:20px; padding:24px 48px 0; height:930px; }
.colL { flex:1.35; display:flex; flex-direction:column; gap:20px; }
.colL .big { position:relative; flex:1.25; }
.colL .b2 { flex:1; }
.overlay { position:absolute; left:0; right:0; bottom:52px; background:rgba(20,20,20,.68); color:#fff; text-align:center; font:700 34px 'Barlow Semi Condensed'; letter-spacing:5px; padding:14px 0; }
.colR { flex:1; display:flex; flex-direction:column; gap:20px; }
.colR .p { flex:1.1; }
.colR .card { position:relative; flex:.8; background:#f4f4f4; display:flex; align-items:flex-end; justify-content:center; }
.card .shot { position:absolute; top:0; left:50%; transform:translate(-50%,-38%); border:6px solid #fff; box-shadow:0 4px 18px rgba(0,0,0,.25); }
.card .info { text-align:center; padding-bottom:32px; }
.card .nm { font:700 42px 'Cinzel'; color:var(--red); letter-spacing:2px; }
.card .role { font:600 19px 'Barlow Semi Condensed'; letter-spacing:7px; margin-top:6px; }
.card .ph2 { font:700 34px 'Playfair Display'; font-style:italic; margin-top:10px; }
.foot { position:absolute; left:48px; right:48px; bottom:90px; }
.ld h3 { font:700 30px 'Barlow Semi Condensed'; letter-spacing:3px; }
.ld .rule { display:flex; align-items:center; gap:8px; margin:8px 0 16px; }
.ld .rule .l { height:2px; background:#111; flex:1; }
.ld .rule .d { width:9px; height:9px; background:var(--red); transform:rotate(45deg); }
.lists { display:flex; gap:60px; }
.lists ul { list-style:none; flex:1; }
.lists li { font:500 21px/1.8 'Barlow Semi Condensed'; padding-left:20px; position:relative; }
.lists li:before { content:""; position:absolute; left:0; top:15px; width:7px; height:7px; background:var(--red); transform:rotate(45deg); }`) +
    `
  <div class="hdr">
    <div><div class="t1">${esc(d.h1[0])} ${esc(d.h1[1])}</div><div class="t2">IN ${esc(d.city.toUpperCase())}, TEXAS</div></div>
    <img src="${B.square}">
  </div>
  <div class="banner">${esc(d.addr)}, ${esc(d.csz)} &nbsp;&nbsp;|&nbsp;&nbsp; ${esc(d.banner_right)}</div>
  <div class="grid">
    <div class="colL">
      <div class="big"><img class="ph" src="${escAttr(d.photos[0])}"><div class="overlay">${esc(d.overlay)}</div></div>
      <div class="b2"><img class="ph" src="${escAttr(d.photos[2])}"></div>
    </div>
    <div class="colR">
      <div class="p"><img class="ph" src="${escAttr(d.photos[1])}"></div>
      <div class="card">
        ${shot(d.agent, 225)}
        <div class="info">
          <div class="nm" data-contact data-agent-name>${esc(d.agent.name.toUpperCase())}</div>
          <div class="role">${esc(d.agent.title)}</div>
          <div class="ph2" data-contact>${esc(d.agent.phone)}</div>
        </div>
      </div>
    </div>
  </div>
  <div class="foot">
    <div class="ld">
      <h3>LISTING DETAILS</h3>
      <div class="rule"><div class="l"></div><div class="d"></div></div>
      <div class="lists">
        <ul>${d.details.slice(0, 3).map((x) => `<li>${esc(x)}</li>`).join("")}</ul>
        <ul>${d.details.slice(3).map((x) => `<li>${esc(x)}</li>`).join("")}</ul>
      </div>
    </div>
  </div>` +
    foot
  );
}

export const LAYOUTS = { v1, v2, v3 } as const;

/** Page dimensions the layouts are built for. */
export const FLYER_WIDTH = 1275;
export const FLYER_HEIGHT = 1650;
