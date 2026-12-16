import "server-only";
import type { Browser } from "playwright-core";
import { FLYER_HEIGHT, FLYER_WIDTH, LAYOUTS } from "@/lib/flyers/layouts";
import { preloadAssets } from "@/lib/flyers/assets";
import type { FlyerData, FlyerVariant } from "@/lib/flyers/types";

/**
 * Headless-Chromium flyer renderer.
 *
 * Two environments, one code path:
 *
 *   - On Vercel, @sparticuz/chromium supplies a Lambda-compatible Chromium.
 *     Its version (149) is pinned to match the Chromium that playwright-core
 *     1.61 speaks CDP to; a mismatch there fails in ways that only show up at
 *     runtime, so the two are pinned together in package.json on purpose.
 *   - Locally it drives whatever Chrome is installed, so QA needs no browser
 *     download and no extra dependency in the deployed bundle.
 *
 * Hobby functions allow 300s and 2GB, so a single flyer (typically a few
 * seconds) has plenty of headroom; the batch size in the fulfill route is what
 * keeps a run inside the budget, not the per-render cost.
 */

const DEFAULT_SCALE = 2;
const NAV_TIMEOUT_MS = 45_000;

export function isServerless(): boolean {
  return Boolean(process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME);
}

/** Local Chrome/Edge locations, tried in order. */
const LOCAL_BROWSERS = [
  process.env.CHROME_EXECUTABLE_PATH ?? "",
  "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
  "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe",
  "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
  "/usr/bin/google-chrome",
  "/usr/bin/chromium",
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
].filter(Boolean);

async function localExecutablePath(): Promise<string> {
  const fs = await import("node:fs");
  for (const candidate of LOCAL_BROWSERS) {
    if (fs.existsSync(candidate)) return candidate;
  }
  throw new Error(
    "No local Chrome found for flyer rendering. Set CHROME_EXECUTABLE_PATH.",
  );
}

async function launchBrowser(): Promise<Browser> {
  const { chromium } = await import("playwright-core");

  if (isServerless()) {
    const sparticuz = (await import("@sparticuz/chromium")).default;
    return chromium.launch({
      args: sparticuz.args,
      executablePath: await sparticuz.executablePath(),
      headless: true,
    });
  }

  return chromium.launch({
    executablePath: await localExecutablePath(),
    headless: true,
    args: ["--no-sandbox", "--disable-dev-shm-usage"],
  });
}

/** Builds the full HTML document for one service + variant. */
export function renderFlyerHtml(variant: FlyerVariant, data: FlyerData): string {
  const layout = LAYOUTS[variant];
  if (!layout) throw new Error(`Unknown flyer variant "${variant}"`);
  preloadAssets();
  return layout(data);
}

export type RenderResult = {
  png: Buffer;
  width: number;
  height: number;
  /** Photo URLs the page could not load. Non-empty means a broken flyer. */
  failedResources: string[];
  ms: number;
};

/**
 * Renders one HTML string to a PNG.
 *
 * Pass an existing browser to render a batch without paying the ~1-2s cold
 * launch per flyer.
 */
export async function renderFlyerPng(
  html: string,
  options: { scale?: number; browser?: Browser } = {},
): Promise<RenderResult> {
  const started = Date.now();
  // Number(undefined) is NaN, and ?? does not catch NaN — so resolve the
  // env override explicitly rather than letting NaN reach the caller as the
  // reported width/height.
  const envScale = Number(process.env.FLYER_SCALE);
  const requested =
    options.scale ?? (Number.isFinite(envScale) && envScale > 0 ? envScale : DEFAULT_SCALE);
  const scale = Number.isFinite(requested) && requested > 0 ? requested : DEFAULT_SCALE;

  const browser = options.browser ?? (await launchBrowser());
  const ownsBrowser = !options.browser;

  const context = await browser.newContext({
    viewport: { width: FLYER_WIDTH, height: FLYER_HEIGHT },
    deviceScaleFactor: scale,
  });
  const page = await context.newPage();

  // A photo that 404s or gets blocked would otherwise render as a blank box
  // and we'd email Bob a broken flyer. Collected and surfaced to the caller.
  const failedResources: string[] = [];
  page.on("requestfailed", (request) => {
    if (!request.url().startsWith("data:")) failedResources.push(request.url());
  });
  page.on("response", (response) => {
    if (response.status() >= 400 && !response.url().startsWith("data:")) {
      failedResources.push(`${response.status()} ${response.url()}`);
    }
  });

  try {
    await page.setContent(html, {
      waitUntil: "networkidle",
      timeout: NAV_TIMEOUT_MS,
    });
    await page.evaluate(() => document.fonts.ready);
    // The reference waited 700ms after fonts settled before shooting; kept so
    // late layout shifts (Great Vibes metrics especially) land the same way.
    await page.waitForTimeout(700);

    const png = await page.screenshot({ type: "png" });

    return {
      png: Buffer.from(png),
      width: Math.round(FLYER_WIDTH * scale),
      height: Math.round(FLYER_HEIGHT * scale),
      failedResources,
      ms: Date.now() - started,
    };
  } finally {
    await context.close().catch(() => {});
    if (ownsBrowser) await browser.close().catch(() => {});
  }
}

/** Renders several flyers on one browser instance. */
export async function withBrowser<T>(
  run: (browser: Browser) => Promise<T>,
): Promise<T> {
  const browser = await launchBrowser();
  try {
    return await run(browser);
  } finally {
    await browser.close().catch(() => {});
  }
}
