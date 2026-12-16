import "server-only";
import type { Browser } from "playwright-core";
import { FLYER_HEIGHT, FLYER_WIDTH } from "@/lib/flyers/layouts";
import { renderFlyerHtml, withBrowser } from "@/lib/flyers/render";
import type { FlyerData, FlyerVariant } from "@/lib/flyers/types";

/**
 * Print-ready PDF alongside the existing PNG.
 *
 * Deliberately a separate module rather than a branch inside render.ts: the
 * PNG path is live and working, and nothing here can reach it. It composes
 * only the exports render.ts already provides (renderFlyerHtml, withBrowser),
 * so the two share the browser-launch logic without sharing a code path.
 *
 * Unlocks the property brochure, the printable sign rider and direct-mail
 * postcards, all of which want vector text rather than a raster screenshot.
 */

/** Physical page size. The layout is authored at FLYER_WIDTH CSS px wide. */
const PAGE_WIDTH_IN = 8.5;
const PAGE_HEIGHT_IN = 11;
const CSS_PX_PER_IN = 96;

/**
 * CSS px are 1/96in in print, so a 1275px-wide layout would emit a 13.3in
 * page at scale 1. Scale it down so the artwork lands on Letter at its
 * intended physical size. Aspect already matches: 1650/1275 === 11/8.5.
 */
const PDF_SCALE = (PAGE_WIDTH_IN * CSS_PX_PER_IN) / FLYER_WIDTH;

export type PdfResult = {
  pdf: Buffer;
  /** Photo URLs the page could not load. Non-empty means a broken flyer. */
  failedResources: string[];
  /** Font size the in-page auto-fit settled on, when it ran. */
  fitSize: number | null;
  /** True when the copy could not be made to fit even at the floor size. */
  fitOverflow: boolean;
  /**
   * Compliance assertions the page failed, in its own words. Empty is the
   * only acceptable value on anything that gets sent.
   *
   * A layout can only check itself once it is laid out -- 535.155(a)(2) is a
   * ratio between two rendered glyph sizes, not a property of the markup. So
   * the page runs its own checks after the fit settles and reports them here,
   * and the caller decides what to do about a failure. Layouts that assert
   * nothing return an empty list, which is why this is not optional.
   */
  complianceFail: string[];
  ms: number;
};

export type HtmlPdfOptions = {
  /** Reuse a launched browser to render a batch without a cold start each. */
  browser?: Browser;
  /**
   * Which pages to keep. Defaults to "1" because a single-sheet layout that
   * overruns would otherwise emit a stray blank second page. Multi-sheet
   * documents (the brochure) pass their own range.
   */
  pageRanges?: string;
};

/**
 * Renders one already-built HTML document to a print-ready PDF.
 *
 * NOTE: page.pdf() is headless-Chromium only. On Vercel that is what runs. A
 * local headed Chrome will reject it - use the PNG path for local QA.
 */
export async function renderHtmlToPdf(
  html: string,
  options: HtmlPdfOptions = {},
): Promise<PdfResult> {
  const { browser, pageRanges = "1" } = options;
  if (!browser) {
    return await withBrowser((launched) =>
      renderHtmlToPdf(html, { ...options, browser: launched }),
    );
  }

  const started = Date.now();
  const failedResources: string[] = [];

  const context = await browser.newContext({
    viewport: { width: FLYER_WIDTH, height: FLYER_HEIGHT },
  });

  try {
    const page = await context.newPage();
    page.on("requestfailed", (request) => {
      failedResources.push(request.url());
    });

    await page.setContent(html, {
      waitUntil: "networkidle",
      timeout: 60_000,
    });
    await page.evaluate(() => document.fonts.ready);

    // The layout ships an in-page auto-fit that shrinks the one variable text
    // block until it clears the bottom block. Wait for it rather than guessing
    // at a timeout. If it never resolves we fall through on the catch.
    await page
      .waitForFunction(
        () => (window as unknown as { __FIT_DONE__?: boolean }).__FIT_DONE__ === true,
        null,
        { timeout: 15_000 },
      )
      .catch(() => undefined);

    const fit = await page.evaluate(() => {
      const w = window as unknown as {
        __FIT_SIZE__?: number;
        __FIT_OVERFLOW__?: boolean;
        __COMPLIANCE_FAIL__?: string[];
      };
      return {
        size: w.__FIT_SIZE__ ?? null,
        overflow: w.__FIT_OVERFLOW__ === true,
        complianceFail: Array.isArray(w.__COMPLIANCE_FAIL__)
          ? w.__COMPLIANCE_FAIL__.map(String)
          : [],
      };
    });

    const pdf = await page.pdf({
      width: PAGE_WIDTH_IN + "in",
      height: PAGE_HEIGHT_IN + "in",
      scale: PDF_SCALE,
      printBackground: true,
      pageRanges,
      margin: { top: "0", right: "0", bottom: "0", left: "0" },
    });

    return {
      pdf: Buffer.from(pdf),
      failedResources,
      fitSize: fit.size,
      fitOverflow: fit.overflow,
      complianceFail: fit.complianceFail,
      ms: Date.now() - started,
    };
  } finally {
    await context.close();
  }
}

/**
 * Renders one flyer to a print-ready PDF.
 *
 * Pass an existing browser to render a batch without paying the cold launch
 * per flyer, exactly as renderFlyerPng does.
 */
export async function renderFlyerPdf(
  variant: FlyerVariant,
  data: FlyerData,
  browser?: Browser,
): Promise<PdfResult> {
  return await renderHtmlToPdf(renderFlyerHtml(variant, data), { browser });
}
