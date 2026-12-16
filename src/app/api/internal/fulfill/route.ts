import { NextResponse } from "next/server";
import { checkWorkerAuth } from "@/lib/worker-auth";
import {
  listAndClaimPendingRequests,
  markAwaitingApproval,
  reclaimStaleProcessing,
  releaseClaim,
  completeRequest,
  type HydratedRequest,
} from "@/lib/worker";
import { getServices } from "@/lib/data";
import { buildAgent, buildFlyerData, type FlyerSource } from "@/lib/flyers/data";
import { buildBriefData, findBrief } from "@/lib/briefs/data";
import { renderBriefPdf } from "@/lib/briefs/layout";
import { buildPacketData } from "@/lib/packets/data";
import { renderPacketPdf } from "@/lib/packets/layout";
import { buildAreaGuide, buildRelocationGuide } from "@/lib/guides/data";
import { buildCostSheet } from "@/lib/costs/data";
import {
  renderAreaGuidePdf,
  renderRelocationGuidePdf,
} from "@/lib/guides/layout";
import { renderCostSheetPdf } from "@/lib/costs/layout";
import { reconcileRosterSeen } from "@/lib/market/roster-history";
import { renderFlyerHtml, renderFlyerPng } from "@/lib/flyers/render";
import { renderBrochurePdf } from "@/lib/flyers/brochure";
import {
  SOCIAL_SIZES,
  renderSocialPng,
  type SocialCanvas,
  type SocialData,
  type SocialResult,
} from "@/lib/flyers/social";
import { packUrls, type RenderedFile } from "@/lib/flyers/output";
import { storeFlyer, isBlobConfigured } from "@/lib/blob";
import { createApprovalToken, ApprovalSecretMissingError } from "@/lib/approval";
import { sendReviewEmail } from "@/lib/notify";
import { SheetNotConfiguredError } from "@/lib/sheets";
import {
  BROCHURE_VARIANT,
  DEFAULT_VARIANT,
  SOCIAL_VARIANT,
  TEMPLATE_VARIANTS,
  isValidVariant,
  type ServiceId,
} from "@/lib/templates/registry";
import type { FlyerData, FlyerVariant } from "@/lib/flyers/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
/** Hobby allows 300s; a batch of 10 renders at ~3s each fits with room over. */
export const maxDuration = 300;

const BATCH_LIMIT = 10;
/** A claim older than this is treated as orphaned by a dead invocation. */
const STALE_CLAIM_MINUTES = 15;
const LISTING_BASE = "https://www.lesliecainrealty.com";

/**
 * POST (or GET) /api/internal/fulfill
 *
 * One pass of the machine: claim pending requests, render each agent's chosen
 * design server-side, park it in Blob, and email the marketing desk a proof
 * with signed approve/reject links. Nothing is sent to an agent here — that
 * only ever happens from an approve click, which is deliberate v1 policy.
 *
 * Auth accepts either INTERNAL_WORKER_TOKEN (the existing worker secret, whose
 * semantics are untouched) or CRON_SECRET, so an external scheduler and
 * Vercel's own cron can both drive it without a second credential to manage.
 *
 * GET is accepted because most cheap schedulers only send GETs.
 */
function authorized(request: Request): boolean {
  if (checkWorkerAuth(request)) return true;

  const cronSecret = process.env.CRON_SECRET ?? "";
  if (!cronSecret) return false;

  const header = request.headers.get("authorization") ?? "";
  return header === `Bearer ${cronSecret}`;
}

function originOf(request: Request): string {
  const explicit = process.env.PUBLIC_SITE_URL;
  if (explicit) return explicit.replace(/\/+$/, "");
  return new URL(request.url).origin;
}

function toFlyerSource(job: HydratedRequest): FlyerSource {
  return {
    service_id: job.service_id,
    address: job.address,
    city: job.city,
    state: job.state,
    zip: job.zip,
    price: job.price,
    soldPrice: job.sold_price,
    soldDate: job.sold_date,
    beds: job.beds,
    baths: job.baths,
    sqft: job.sqft,
    description: job.description,
    photos: job.photos,
    agentName: job.agent_name,
    agentPhone: job.agent_phone,
    agentEmail: job.agent_contact_email,
    agentHeadshotUrl: job.agent_headshot_url,
    eventDatetime: job.extra_fields?.event_datetime ?? "",
    lotSize: job.lot_size,
    propertyType: job.property_type,
  };
}

function variantOf(job: HydratedRequest): FlyerVariant {
  const requested = (job.template_variant || "").trim();
  return (
    isValidVariant(job.service_id, requested) ? requested : DEFAULT_VARIANT
  ) as FlyerVariant;
}

function designName(serviceId: string, variant: string): string {
  return (
    (TEMPLATE_VARIANTS[serviceId as ServiceId] ?? []).find(
      (entry) => entry.id === variant,
    )?.name ?? variant
  );
}

/**
 * True only when the agent asked for the brochure AND the registry currently
 * offers it for that service. Gating on the registry lets the render path ship
 * ahead of the gallery card: until an entry exists, nothing can reach this.
 */
function isBrochureRequest(job: HydratedRequest): boolean {
  const requested = (job.template_variant || "").trim();
  return requested === BROCHURE_VARIANT && isValidVariant(job.service_id, requested);
}

/**
 * What one job produced. complianceFail is the layout's own verdict on itself
 * -- see PdfResult. Only the PDF layouts assert anything today, so the PNG
 * paths leave it empty rather than pretending they checked.
 */
type RenderedSet = {
  files: RenderedFile[];
  failedResources: string[];
  complianceFail?: string[];
  ms: number;
};

const SOCIAL_CANVASES = Object.keys(SOCIAL_SIZES) as SocialCanvas[];

/**
 * True when the agent asked for the social pack AND the registry offers it.
 */
function isSocialRequest(job: HydratedRequest): boolean {
  const requested = (job.template_variant || "").trim();
  return requested === SOCIAL_VARIANT && isValidVariant(job.service_id, requested);
}

/**
 * One job, one or more files.
 *
 * Flyers are a single PNG, the brochure a single PDF, the social pack three
 * PNGs at three different pixel sizes. Everything downstream works on the list,
 * so it does not have to know which kind of request it is handling.
 *
 * The three social canvases share one browser: launching Chromium is the
 * expensive part, and paying for it three times per request would put a batch
 * of ten over maxDuration.
 */
async function renderFiles(
  job: HydratedRequest,
  variant: FlyerVariant,
  data: FlyerData,
): Promise<RenderedSet> {
  const stem = `${job.service_id}-${job.request_id}`;

  if (isSocialRequest(job)) {
    const social: SocialData = { ...data, occasion: data.overlay };
    // One Chromium per canvas, launched fresh. Sharing a single instance was
    // tried first and took the whole pack down when the process died between
    // canvases in the lambda ("browserContext.newPage: ... has been closed",
    // caught in the phase-1 end-to-end test). Three short launches cost a few
    // seconds against a 300s budget, isolate a crash to one canvas, and the
    // single retry below covers a flaky launch.
    const out: { canvas: SocialCanvas; result: SocialResult }[] = [];
    for (const canvas of SOCIAL_CANVASES) {
      let result: SocialResult;
      try {
        result = await renderSocialPng(canvas, social);
      } catch (caught) {
        console.error(`social ${canvas} render failed once, retrying`, caught);
        result = await renderSocialPng(canvas, social);
      }
      out.push({ canvas, result });
    }
    return {
      files: out.map(({ canvas, result }) => ({
        slot: canvas,
        filename: `${stem}-${canvas}.png`,
        bytes: result.png,
        format: "png" as const,
      })),
      failedResources: out.flatMap(({ result }) => result.failedResources),
      ms: out.reduce((total, { result }) => total + result.ms, 0),
    };
  }

  if (isBrochureRequest(job)) {
    const out = await renderBrochurePdf(data);
    return {
      files: [
        { slot: variant, filename: `${stem}-${variant}.pdf`, bytes: out.pdf, format: "pdf" as const },
      ],
      failedResources: out.failedResources,
      /* The brochure layout asserts nothing yet, so this is empty today. It is
         wired through anyway: the day it grows assertions they are enforced
         without anyone having to remember this line exists. */
      complianceFail: out.complianceFail,
      ms: out.ms,
    };
  }

  const out = await renderFlyerPng(renderFlyerHtml(variant, data));
  return {
    files: [
      { slot: variant, filename: `${stem}-${variant}.png`, bytes: out.png, format: "png" as const },
    ],
    failedResources: out.failedResources,
    ms: out.ms,
  };
}

/**
 * One brief, one PDF.
 *
 * An unresolvable answer throws rather than falling back to some other town's
 * brief: sending a lead the wrong market is worse than sending them nothing,
 * and the catch upstream files the request as failed with the reason on it.
 */
async function renderBriefFiles(
  job: HydratedRequest,
): Promise<RenderedSet> {
  const answer = (job.extra_fields?.brief ?? "").trim();
  const brief = await findBrief(answer);
  if (!brief) {
    throw new Error(`No market brief matches "${answer || "(blank)"}"`);
  }

  const data = await buildBriefData(brief);
  const out = await renderBriefPdf(data, buildAgent(toFlyerSource(job)));

  return {
    files: [
      {
        slot: brief.brief_id,
        filename: `${job.service_id}-${job.request_id}-${brief.brief_id}.pdf`,
        bytes: out.pdf,
        format: "pdf" as const,
      },
    ],
    failedResources: out.failedResources,
    complianceFail: out.complianceFail,
    ms: out.ms,
  };
}

/**
 * One packet, one PDF.
 *
 * Same contract as renderBriefFiles: an unresolvable town or price range throws
 * rather than quietly substituting a neighbouring market, and the catch upstream
 * files the request as failed with the reason on it.
 */
async function renderPacketFiles(
  job: HydratedRequest,
): Promise<RenderedSet> {
  const extra = job.extra_fields ?? {};
  const out = await renderPacketPdf(
    await buildPacketData({
      sellerName: (extra.seller_name ?? "").trim(),
      propertyAddress: (extra.property_address ?? "").trim(),
      town: (extra.town ?? "").trim(),
      bandLabel: (extra.price_band ?? "").trim(),
    }),
    buildAgent(toFlyerSource(job)),
  );

  return {
    files: [
      {
        slot: "packet",
        filename: `${job.service_id}-${job.request_id}.pdf`,
        bytes: out.pdf,
        format: "pdf" as const,
      },
    ],
    failedResources: out.failedResources,
    complianceFail: out.complianceFail,
    ms: out.ms,
  };
}

/** One town's area guide, one PDF. Same throw-rather-than-substitute contract. */
async function renderAreaGuideFiles(
  job: HydratedRequest,
): Promise<RenderedSet> {
  const town = (job.extra_fields?.town ?? "").trim();
  const out = await renderAreaGuidePdf(
    await buildAreaGuide(town),
    buildAgent(toFlyerSource(job)),
  );

  return {
    files: [
      {
        slot: "guide",
        filename: `${job.service_id}-${job.request_id}.pdf`,
        bytes: out.pdf,
        format: "pdf" as const,
      },
    ],
    failedResources: out.failedResources,
    complianceFail: out.complianceFail,
    ms: out.ms,
  };
}

/**
 * The buyer's cost-to-own worksheet.
 *
 * Every other renderer here can lean on the archive when a field is thin.
 * This one cannot. A missing rate or a missing price has no honest
 * substitute, so buildCostSheet throws and the job fails where somebody can
 * see it, rather than producing a page with a confident wrong number on it.
 */
async function renderCostSheetFiles(job: HydratedRequest): Promise<RenderedSet> {
  const field = (name: string) => (job.extra_fields?.[name] ?? "").trim();
  const out = await renderCostSheetPdf(
    await buildCostSheet({
      town: field("town"),
      address: field("address"),
      price: field("price"),
      downPayment: field("down_payment"),
      ratePercent: field("rate_percent"),
      termYears: field("term_years"),
      taxRatePercent: field("tax_rate_percent"),
      insuranceAnnual: field("insurance_annual"),
      hoaMonthly: field("hoa_monthly"),
      mortgageInsuranceMonthly: field("mortgage_insurance_monthly"),
    }),
    buildAgent(toFlyerSource(job)),
  );

  return {
    files: [
      {
        slot: "worksheet",
        filename: `${job.service_id}-${job.request_id}.pdf`,
        bytes: out.pdf,
        format: "pdf" as const,
      },
    ],
    failedResources: out.failedResources,
    complianceFail: out.complianceFail,
    ms: out.ms,
  };
}

/** The relocation guide: every town compared, then the one they asked about. */
async function renderRelocationGuideFiles(
  job: HydratedRequest,
): Promise<RenderedSet> {
  const town = (job.extra_fields?.town ?? "").trim();
  const out = await renderRelocationGuidePdf(
    await buildRelocationGuide(town),
    buildAgent(toFlyerSource(job)),
  );

  return {
    files: [
      {
        slot: "guide",
        filename: `${job.service_id}-${job.request_id}.pdf`,
        bytes: out.pdf,
        format: "pdf" as const,
      },
    ],
    failedResources: out.failedResources,
    complianceFail: out.complianceFail,
    ms: out.ms,
  };
}

/**
 * The services with no listing behind them.
 *
 * Everything one of these needs comes from the agent's answer plus the
 * archive, so they all take the same detour around buildFlyerData, which
 * would otherwise be handed a blank listing and dutifully build a flyer about
 * nothing.
 *
 * A table rather than a chain of isBriefRequest()/isPacketRequest() tests
 * because three separate chains had to agree with each other -- which
 * renderer runs, what the proof calls the design, and what identifies the job
 * on a proof that has no address -- and adding a fourth kind meant getting
 * all three right again in three different places. Now a new document is one
 * entry.
 */
type DocumentService = {
  serviceId: string;
  /** What the proof email calls it. */
  designName: string;
  /** The only thing identifying the job where there is no listing address. */
  subjectOf: (job: HydratedRequest) => string;
  render: (job: HydratedRequest) => Promise<RenderedSet>;
};

const DOCUMENT_SERVICES: DocumentService[] = [
  {
    serviceId: "brief_maker",
    designName: "Area Market Brief",
    subjectOf: (job) => (job.extra_fields?.brief ?? "").trim(),
    render: renderBriefFiles,
  },
  {
    serviceId: "pre_listing_packet",
    designName: "Pre-Listing Packet",
    subjectOf: (job) => (job.extra_fields?.property_address ?? "").trim(),
    render: renderPacketFiles,
  },
  {
    serviceId: "area_guide",
    designName: "Area Guide",
    subjectOf: (job) => (job.extra_fields?.town ?? "").trim(),
    render: renderAreaGuideFiles,
  },
  {
    serviceId: "relocation_guide",
    designName: "Relocation Guide",
    subjectOf: (job) => (job.extra_fields?.town ?? "").trim(),
    render: renderRelocationGuideFiles,
  },
  {
    serviceId: "cost_to_own",
    designName: "Cost to Own",
    /* The address if they gave one, the town otherwise. A worksheet is often
       run on a price rather than on a house, and "Tyler" beats a blank
       subject line on the proof. */
    subjectOf: (job) =>
      (job.extra_fields?.address || job.extra_fields?.town || "").trim(),
    render: renderCostSheetFiles,
  },
];

/** The document renderer for this job, or null when it is an ordinary flyer. */
function documentServiceFor(job: HydratedRequest): DocumentService | null {
  return (
    DOCUMENT_SERVICES.find((entry) => entry.serviceId === job.service_id) ?? null
  );
}

async function run(request: Request) {
  if (!authorized(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const started = Date.now();
  const origin = originOf(request);

  try {
    // Recover anything a previous invocation claimed and then died holding.
    const reclaimed = await reclaimStaleProcessing(STALE_CLAIM_MINUTES);

    /* Write down anyone new on the roster before they can leave it.
     *
     * This is the only thing in the system that wakes up on its own, which is
     * why the bookkeeping lives here rather than in the sweeper: the sweeper
     * is a skill somebody has to install and run, and the cost of forgetting
     * is silent -- a departed agent's closings simply stop counting and every
     * median moves. Steady state is one read and no writes.
     *
     * It must never take fulfillment down with it. Nothing here is worth an
     * agent's flyer not rendering, and the failure mode without it is the
     * behaviour that shipped for months. */
    let rosterRemembered: string[] = [];
    let rosterError: string | null = null;
    try {
      rosterRemembered = await reconcileRosterSeen();
    } catch (caught) {
      rosterError = caught instanceof Error ? caught.message : String(caught);
    }

    const claim = await listAndClaimPendingRequests({
      limit: BATCH_LIMIT,
      requirePhotos: true,
    });

    const services = await getServices();
    const rendered: Record<string, unknown>[] = [];
    const failed: Record<string, unknown>[] = [];

    if (claim.ready.length > 0) {
      try {
        // One browser per flyer, not one per batch.
        //
        // Sharing an instance across a batch is faster on paper but crashed on
        // the second render in a 2GB function: "Target page, context or
        // browser has been closed". A 2550x3300 screenshot is a ~33MB raw
        // surface before Chromium's own overhead, and the first render's
        // memory is not fully returned. Paying ~1.5s of launch per flyer buys
        // a batch that actually completes; ten still finish inside maxDuration
        // with room to spare.
        for (const job of claim.ready) {
          const variant = variantOf(job);
          const service = services.find(
            (entry) => entry.service_id === job.service_id,
          );
          const serviceName = service?.display_name || job.service_id;
          const document = documentServiceFor(job);

          try {
            const assets = document
              ? await document.render(job)
              : await renderFiles(job, variant, buildFlyerData(toFlyerSource(job)));

            // A photo that failed to load would print as a white box. Better to
            // fail loudly and let Bob look than to email him a broken proof.
            /* The layout told us it broke a TREC rule on itself. That is a
               fail, not a warning: a finished-looking PDF whose broker line
               is undersized is worse than no PDF at all, because it looks
               ready to send. */
            if (assets.complianceFail && assets.complianceFail.length > 0) {
              await completeRequest(job.request_id, {
                status: "failed",
                notes: `Compliance assertion failed: ${assets.complianceFail.join(" | ")}`.slice(0, 480),
              });
              failed.push({
                request_id: job.request_id,
                reason: "compliance assertion failed",
                detail: assets.complianceFail,
              });
              continue;
            }

            if (assets.failedResources.length > 0) {
              await completeRequest(job.request_id, {
                status: "failed",
                notes: `Render had unreachable images: ${assets.failedResources.slice(0, 3).join(" | ")}`.slice(0, 480),
              });
              failed.push({
                request_id: job.request_id,
                reason: "unreachable images",
                detail: assets.failedResources.slice(0, 3),
              });
              continue;
            }

            const stored = await Promise.all(
              assets.files.map((file) =>
                storeFlyer(job.request_id, job.service_id, file.slot, file.bytes, file.format),
              ),
            );
            // First failure explains the whole set; they share one store.
            const blobReason = stored.reduce<string>(
              (found, one) => found || (one.stored ? "" : one.reason),
              "",
            );
            const flyerUrl = packUrls(stored.flatMap((one) => (one.stored ? [one.url] : [])));
            const [primary, ...extras] = assets.files;

            const listingUrl = job.url_path
              ? `${LISTING_BASE}${job.url_path.startsWith("/") ? "" : "/"}${job.url_path}`
              : "";

            const emailed = await sendReviewEmail({
              requestId: job.request_id,
              serviceName,
              designName: document
                ? document.designName
                : designName(job.service_id, variant),
              agentName: job.agent_name,
              agentEmail: job.agent_email,
              /* A document has no address. Whatever the agent asked for -- a
                 town, a town and band, a seller's property -- is the only
                 thing that identifies it on the proof. */
              listing: document
                ? document.subjectOf(job)
                : [job.address, job.city, job.state].filter(Boolean).join(", "),
              eventDatetime: job.extra_fields?.event_datetime ?? "",
              listingUrl,
              flyerUrl,
              approveUrl: `${origin}/api/approve?token=${encodeURIComponent(createApprovalToken(job.request_id, "approve"))}`,
              rejectUrl: `${origin}/api/approve?token=${encodeURIComponent(createApprovalToken(job.request_id, "reject"))}`,
              statusUrl: `${origin}/status/${job.request_id}`,
              png: primary.bytes,
              filename: primary.filename,
              extraFiles: extras.map((file) => ({ filename: file.filename, bytes: file.bytes })),
            });

            await markAwaitingApproval(
              job.request_id,
              flyerUrl,
              [
                `rendered ${new Date().toISOString()}`,
                blobReason ? `blob unavailable: ${blobReason}` : "",
                emailed ? "" : "review email did not send",
              ]
                .filter(Boolean)
                .join(" · ")
                .slice(0, 480),
            );

            rendered.push({
              request_id: job.request_id,
              service: job.service_id,
              variant,
              bytes: assets.files.reduce((total, file) => total + file.bytes.length, 0),
              ms: assets.ms,
              flyer_url: flyerUrl,
              review_emailed: emailed,
            });
          } catch (caught) {
            const reason =
              caught instanceof Error ? caught.message : String(caught);
            console.error(`Fulfill failed for ${job.request_id}:`, caught);
            await completeRequest(job.request_id, {
              status: "failed",
              notes: `Render failed: ${reason}`.slice(0, 480),
            });
            failed.push({ request_id: job.request_id, reason });
          }
        }
      } catch (caught) {
        // The browser never came up (or died taking the batch with it). Give
        // every row that hasn't already reached a terminal state back to the
        // queue rather than leaving the batch stranded.
        const reason = caught instanceof Error ? caught.message : String(caught);
        console.error("Fulfillment batch failed before completing:", caught);

        const settled = new Set([
          ...rendered.map((r) => r.request_id as string),
          ...failed.map((r) => r.request_id as string),
        ]);
        const released: string[] = [];
        for (const job of claim.ready) {
          if (settled.has(job.request_id)) continue;
          if (await releaseClaim(job.request_id)) released.push(job.request_id);
        }

        return NextResponse.json(
          {
            ok: false,
            error: reason,
            released_back_to_pending: released,
            rendered,
            failed,
          },
          { status: 500 },
        );
      }
    }

    return NextResponse.json({
      ok: true,
      ms: Date.now() - started,
      blob_configured: isBlobConfigured(),
      reclaimed_stale: reclaimed,
      // Names recorded for the first time this run. Empty on almost every run.
      roster_remembered: rosterRemembered,
      roster_error: rosterError,
      rendered,
      failed,
      auto_failed: claim.auto_failed,
      // Photo-less requests stay pending on purpose; they are reported so the
      // desk can chase the sweeper feed or handle one by hand.
      needs_manual_handling: claim.needs_attention,
    });
  } catch (caught) {
    if (caught instanceof SheetNotConfiguredError) {
      return NextResponse.json({ error: caught.message }, { status: 503 });
    }
    if (caught instanceof ApprovalSecretMissingError) {
      return NextResponse.json({ error: caught.message }, { status: 503 });
    }
    console.error("Fulfillment run failed:", caught);
    return NextResponse.json(
      { error: caught instanceof Error ? caught.message : "Fulfillment failed" },
      { status: 500 },
    );
  }
}

export async function POST(request: Request) {
  return run(request);
}

export async function GET(request: Request) {
  return run(request);
}
