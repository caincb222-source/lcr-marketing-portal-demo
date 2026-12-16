#!/usr/bin/env node
/**
 * Renders all 15 service x variant flyers from the SAME data the approved
 * round3 proofs used, so the port can be compared against them apples to
 * apples. Any visual difference here is a porting bug, not a data difference.
 *
 * Usage:
 *   node --experimental-strip-types --import ./scripts/register-loader.mjs \
 *        scripts/render-proofs.mjs [outDir]
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const REF_ASSETS =
  "./data/portal-phase2/render-reference/assets";

const { renderFlyerHtml, renderFlyerPng, withBrowser } = await import(
  "@/lib/flyers/render"
);

const outDir = path.resolve(process.argv[2] ?? path.join(ROOT, "proof-out"));
fs.mkdirSync(outDir, { recursive: true });

function uri(file, mime) {
  const base64 = fs.readFileSync(path.join(REF_ASSETS, file)).toString("base64");
  return `data:${mime};base64,${base64}`;
}

const PH = [
  uri("hero.jpg", "image/jpeg"),
  uri("p2.jpg", "image/jpeg"),
  uri("p3.jpg", "image/jpeg"),
];

const LESLIE = {
  name: "Leslie Cain",
  title: "BROKER",
  titlePretty: "Broker",
  phone: "555-010-0100",
  email: "demo.agent@example.com",
  headshot: uri("headshot.jpg", "image/jpeg"),
  initials: "LC",
};

const COMMON = { agent: LESLIE, photos: PH };

/* Transcribed verbatim from render-reference/gen.js SERVICES. */
const SERVICES = {
  new_listing: {
    ...COMMON,
    script: ["Just", "LISTED"], h1: ["JUST", "LISTED"],
    addr: "15883 Crazy Horse", csz: "Lindale, TX 75771", city: "Lindale",
    badge: "$475,000", v2_price: "$475,000", banner_right: "$475,000",
    overlay: "NEWER CONSTRUCTION",
    desc: "Gorgeous newer construction home with tons of storage, including a large pantry and huge utility closet off the mudroom. A wall of picture windows provides natural light and views of the wooded backyard. Amenities include whole-house water filtration and central vac, a beautiful primary suite with double sinks, vanity, large walk-in closet, separate shower and garden tub, and a formal dining room with tray ceiling.",
    stats: [["bed", "4 BEDROOM"], ["bath", "3 BATHROOM"], ["home", "2,469 SQFT"]],
    chips: [["bed", "4 Bedrooms"], ["bath", "3 Bathrooms"], ["home", "2,469 sq ft"], ["tree", "Wooded Backdrop"]],
    details: ["4 Bedrooms · 3 Full Bathrooms", "2,469 Square Feet", "Newer Construction", "Whole-House Water Filtration & Central Vac", "Wall of Picture Windows", "Offered at $475,000"],
  },
  price_drop: {
    ...COMMON,
    script: ["Price", "IMPROVED"], h1: ["PRICE", "IMPROVED"],
    addr: "15883 Crazy Horse", csz: "Lindale, TX 75771", city: "Lindale",
    badge: "$475,000", badge_sub: "WAS $485,000", v2_price: "$475,000", v2_price_sub: "was $485,000",
    banner_right: "NOW $475,000", overlay: "NEW PRICE",
    desc: "New price, same stunning home — now $475,000. Gorgeous newer construction with a wall of picture windows, wooded backyard views, whole-house water filtration and central vac, and a beautiful primary suite with garden tub, separate shower, and large walk-in closet. Opportunities like this don’t wait — schedule your showing today.",
    stats: [["bed", "4 BEDROOM"], ["bath", "3 BATHROOM"], ["home", "2,469 SQFT"]],
    chips: [["tag", "Now $475,000"], ["bed", "4 Bedrooms"], ["bath", "3 Bathrooms"], ["home", "2,469 sq ft"]],
    details: ["Now $475,000 — Was $485,000", "4 Bedrooms · 3 Full Bathrooms", "2,469 Square Feet", "Newer Construction", "Wall of Picture Windows, Wooded Backdrop", "New Price — $475,000"],
  },
  open_house: {
    ...COMMON,
    script: ["Open", "HOUSE"], h1: ["OPEN", "HOUSE"],
    addr: "15883 Crazy Horse", csz: "Lindale, TX 75771", city: "Lindale",
    badge: "$475,000", v2_price: "$475,000", banner_right: "SAT, AUG 29 · 1–3 PM",
    event: "SATURDAY, AUGUST 29  |  1–3 PM",
    overlay: "OPEN HOUSE",
    desc: "Join us Saturday, August 29 from 1–3 PM and tour this gorgeous newer construction home in person. A wall of picture windows, wooded backyard views, whole-house water filtration and central vac, and a beautiful primary suite with garden tub and separate shower — offered at $475,000. Come see it for yourself!",
    stats: [["bed", "4 BEDROOM"], ["bath", "3 BATHROOM"], ["home", "2,469 SQFT"]],
    chips: [["cal", "Sat, Aug 29 · 1–3 PM"], ["bed", "4 Bedrooms"], ["bath", "3 Bathrooms"], ["home", "2,469 sq ft"]],
    details: ["Saturday, August 29 · 1–3 PM", "4 Bedrooms · 3 Full Bathrooms · 2,469 SqFt", "Offered at $475,000", "Newer Construction", "Wall of Picture Windows", "Wooded Backyard Views"],
  },
  just_sold: {
    ...COMMON,
    script: ["Just", "SOLD"], h1: ["JUST", "SOLD"],
    addr: "1444 Tanglewood Dr. West", csz: "Hideaway, TX 75771", city: "Hideaway",
    badge: "SOLD", v2_price: "SOLD · JULY 2026", banner_right: "SOLD · JULY 2026",
    overlay: "SOLD", h3: "ANOTHER ONE SOLD",
    desc: "SOLD in Hideaway! This 4-bedroom, 4-bath home on Tanglewood Dr. West has officially closed. In any market, the right preparation, pricing, and negotiation are what carry a home to the closing table — and that’s exactly what Leslie Cain Realty delivers. Thinking about your next move? Let’s talk about what your home could do on the market.",
    stats: [["bed", "4 BEDROOM"], ["bath", "4 BATHROOM"], ["home", "2,644 SQFT"]],
    chips: [["key", "Sold · July 2026"], ["bed", "4 Bedrooms"], ["bath", "4 Bathrooms"], ["home", "2,644 sq ft"]],
    details: ["4 Bedrooms · 4 Bathrooms", "2,644 Square Feet", "Hideaway Lake & Golf Community", "Sold July 2026", "Listed by Leslie Cain", "Thinking of selling? Call 555-010-0100"],
  },
  under_contract: {
    ...COMMON,
    script: ["Under", "CONTRACT"], h1: ["UNDER", "CONTRACT"],
    addr: "128 Colorado", csz: "Van, TX 75790", city: "Van",
    badge: "$438,500", v2_price: "$438,500", banner_right: "UNDER CONTRACT",
    overlay: "UNDER CONTRACT",
    desc: "Under contract in Van! This 4-bedroom, 3-bath home on Colorado Street is headed to the closing table. Buyers are active all across East Texas right now — if you’ve been thinking about selling, your home could be next. Call Leslie Cain Realty for a free look at what your home is worth in today’s market.",
    stats: [["bed", "4 BEDROOM"], ["bath", "3 BATHROOM"], ["home", "2,511 SQFT"]],
    chips: [["key", "Under Contract"], ["bed", "4 Bedrooms"], ["bath", "3 Bathrooms"], ["home", "2,511 sq ft"]],
    details: ["4 Bedrooms · 3 Bathrooms", "2,511 Square Feet", "Listed at $438,500", "Under Contract in Van", "Leslie Cain Realty", "Buyers are active — call 555-010-0100"],
  },
};

const scale = Number(process.env.FLYER_SCALE ?? 2);
console.log(`rendering 15 flyers at scale ${scale} -> ${outDir}\n`);

let failures = 0;
await withBrowser(async (browser) => {
  for (const [service, data] of Object.entries(SERVICES)) {
    for (const variant of ["v1", "v2", "v3"]) {
      const html = renderFlyerHtml(variant, data);
      const result = await renderFlyerPng(html, { browser, scale });
      const file = path.join(outDir, `${service}-${variant}.png`);
      fs.writeFileSync(file, result.png);

      const broken = result.failedResources.length;
      if (broken) failures += 1;
      console.log(
        `  ${service.padEnd(15)} ${variant}  ${String(result.png.length).padStart(8)} bytes  ` +
          `${result.width}x${result.height}  ${String(result.ms).padStart(5)}ms` +
          (broken ? `  BROKEN RESOURCES: ${result.failedResources.slice(0, 2).join(", ")}` : ""),
      );
    }
  }
});

console.log(
  failures === 0
    ? "\nall 15 rendered with no failed resources"
    : `\n${failures} render(s) had failed resources`,
);
process.exit(failures === 0 ? 0 : 1);
