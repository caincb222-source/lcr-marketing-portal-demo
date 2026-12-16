import "server-only";
import fs from "node:fs";
import path from "node:path";

/**
 * Brand images and fonts, inlined into the flyer HTML as data URIs.
 *
 * The reference `gen.js` loaded these from `assets/` and `node_modules/`
 * relative to a file:// page. A serverless render has neither, and pointing at
 * our own https origin would make every flyer depend on a second network hop
 * from inside the function. Inlining makes the page self-contained: once the
 * HTML string exists, rendering it needs no network at all except the listing
 * photos.
 *
 * Everything read here lives under public/, which next.config.ts force-includes
 * in the function bundle via outputFileTracingIncludes.
 */

const cache = new Map<string, string>();

function dataUri(relativePath: string, mime: string): string {
  const cached = cache.get(relativePath);
  if (cached) return cached;

  const full = path.join(process.cwd(), "public", relativePath);
  const base64 = fs.readFileSync(full).toString("base64");
  const uri = `data:${mime};base64,${base64}`;

  cache.set(relativePath, uri);
  return uri;
}

/** Brand marks the layouts reference. Keys match the reference's asset names. */
export function brandAssets() {
  return {
    monogram: dataUri("brand/lcr-monogram.png", "image/png"),
    nametext: dataUri("brand/lcr-nametext.png", "image/png"),
    landscape: dataUri(
      "brand/LCR-logo-landscape-1200x300-transparent.png",
      "image/png",
    ),
    square: dataUri(
      "brand/LCR-logo-square-1200x1200-transparent.png",
      "image/png",
    ),
    lockup: dataUri("brand/lcr-lockup-official.png", "image/png"),
  };
}

type FontFace = {
  family: string;
  weight: number;
  style: "normal" | "italic";
  file: string;
};

/** Exactly the faces shared.css declared, same families and weights. */
const FONT_FACES: FontFace[] = [
  { family: "Cinzel", weight: 700, style: "normal", file: "cinzel-latin-700-normal.woff2" },
  { family: "Cinzel", weight: 800, style: "normal", file: "cinzel-latin-800-normal.woff2" },
  { family: "Playfair Display", weight: 400, style: "normal", file: "playfair-display-latin-400-normal.woff2" },
  { family: "Playfair Display", weight: 400, style: "italic", file: "playfair-display-latin-400-italic.woff2" },
  { family: "Playfair Display", weight: 700, style: "normal", file: "playfair-display-latin-700-normal.woff2" },
  { family: "Playfair Display", weight: 700, style: "italic", file: "playfair-display-latin-700-italic.woff2" },
  { family: "Playfair Display", weight: 900, style: "normal", file: "playfair-display-latin-900-normal.woff2" },
  { family: "Barlow Semi Condensed", weight: 400, style: "normal", file: "barlow-semi-condensed-latin-400-normal.woff2" },
  { family: "Barlow Semi Condensed", weight: 500, style: "normal", file: "barlow-semi-condensed-latin-500-normal.woff2" },
  { family: "Barlow Semi Condensed", weight: 600, style: "normal", file: "barlow-semi-condensed-latin-600-normal.woff2" },
  { family: "Barlow Semi Condensed", weight: 700, style: "normal", file: "barlow-semi-condensed-latin-700-normal.woff2" },
  { family: "Great Vibes", weight: 400, style: "normal", file: "great-vibes-latin-400-normal.woff2" },
];

let fontCss: string | null = null;

/** The @font-face block, byte-identical in effect to shared.css. */
export function fontFaceCss(): string {
  if (fontCss) return fontCss;

  fontCss = FONT_FACES.map((face) => {
    const uri = dataUri(`flyer-fonts/${face.file}`, "font/woff2");
    return `@font-face{font-family:'${face.family}';font-weight:${face.weight};font-style:${face.style};src:url('${uri}') format('woff2');}`;
  }).join("\n");

  return fontCss;
}

/** Warms the cache so the first render doesn't pay the read + base64 cost. */
export function preloadAssets(): void {
  brandAssets();
  fontFaceCss();
}
