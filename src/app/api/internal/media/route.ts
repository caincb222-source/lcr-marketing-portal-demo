import { NextResponse } from "next/server";
import { checkWorkerAuth } from "@/lib/worker-auth";
import { isBlobConfigured, blobAuthMode, blobProblem } from "@/lib/blob";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * Media plumbing for listing photos.
 *
 * Lofty blocks Vercel's IPs from reading lesliecainrealty.com pages, so the
 * renderer can never discover photos itself. Photos reach the sheet one of two
 * ways, and which one we need depends on whether the image CDN blocks us too:
 *
 *   - If img.chime.me serves Vercel, the sweeper writes CDN URLs straight into
 *     hero_photo/photo_2/photo_3 and the renderer hotlinks them.
 *   - If it doesn't, the sweeper POSTs the bytes here instead; they land in
 *     Blob and the sweeper writes those URLs into the same columns. Nothing
 *     downstream changes either way.
 *
 * GET runs the reachability check that decides it, from inside a deployed
 * function — the only place the answer is meaningful.
 */

function authorized(request: Request): boolean {
  if (checkWorkerAuth(request)) return true;
  const cronSecret = process.env.CRON_SECRET ?? "";
  if (!cronSecret) return false;
  return (request.headers.get("authorization") ?? "") === `Bearer ${cronSecret}`;
}

/** Only hosts we actually source listing media from. Not an open proxy. */
const ALLOWED_HOSTS = new Set([
  "img.chime.me",
  "cdn.chime.me",
  "cdn.lofty.com",
  "www.lesliecainrealty.com",
]);

function hostAllowed(raw: string): boolean {
  try {
    return ALLOWED_HOSTS.has(new URL(raw).hostname);
  } catch {
    return false;
  }
}

/* ------------------------------------------------------------------ */
/* GET — reachability probe                                            */
/* ------------------------------------------------------------------ */

const DEFAULT_PROBES = [
  "https://img.chime.me/image/fs/chime-asset/default/1_0_0/default.jpg",
  "https://cdn.lofty.com/image/fs/web/2026610/0/57a8db2c-90bb-4765-9187-a3dd77185e08/original_48923589-a409-4589-9ed2-ad80138748e1.jpeg",
  "https://www.lesliecainrealty.com/",
];

export async function GET(request: Request) {
  if (!authorized(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const extra = new URL(request.url).searchParams.getAll("url").filter(hostAllowed);
  const targets = [...DEFAULT_PROBES, ...extra];

  const results = await Promise.all(
    targets.map(async (url) => {
      const started = Date.now();
      try {
        const response = await fetch(url, {
          redirect: "follow",
          headers: {
            // Same headers the sweeper would send; a naked fetch gets blocked
            // by things that would happily serve a browser.
            "User-Agent":
              "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/149.0.0.0 Safari/537.36",
            Accept: "image/avif,image/webp,image/*,*/*;q=0.8",
          },
        });
        const bytes = response.ok
          ? (await response.arrayBuffer().catch(() => new ArrayBuffer(0))).byteLength
          : 0;
        return {
          url,
          ok: response.ok,
          status: response.status,
          content_type: response.headers.get("content-type") ?? "",
          bytes,
          ms: Date.now() - started,
        };
      } catch (caught) {
        return {
          url,
          ok: false,
          status: 0,
          error: caught instanceof Error ? caught.message : String(caught),
          ms: Date.now() - started,
        };
      }
    }),
  );

  const chime = results.filter((r) => r.url.includes("chime.me"));

  // A header value must be Latin-1. An env var carrying a smart quote, arrow
  // or non-breaking space fails deep inside the Blob SDK with a ByteString
  // error that names no variable, so report the SHAPE of each secret here.
  // No secret value is ever returned — only length and first bad codepoint.
  const shapeOf = (name: string) => {
    const value = process.env[name] ?? "";
    let badIndex = -1;
    let badCode = 0;
    for (let i = 0; i < value.length; i += 1) {
      if (value.charCodeAt(i) > 255) {
        badIndex = i;
        badCode = value.charCodeAt(i);
        break;
      }
    }
    return {
      set: value.length > 0,
      length: value.length,
      header_safe: badIndex === -1,
      ...(badIndex === -1
        ? {}
        : { first_bad_index: badIndex, first_bad_codepoint: badCode }),
    };
  };

  return NextResponse.json({
    secret_shapes: {
      BLOB_STORE_ID: shapeOf("BLOB_STORE_ID"),
      VERCEL_OIDC_TOKEN: shapeOf("VERCEL_OIDC_TOKEN"),
      BLOB_READ_WRITE_TOKEN: shapeOf("BLOB_READ_WRITE_TOKEN"),
      RESEND_API_KEY: shapeOf("RESEND_API_KEY"),
      APPROVAL_SECRET: shapeOf("APPROVAL_SECRET"),
      NOTIFY_FROM: shapeOf("NOTIFY_FROM"),
    },
    from: "vercel-function",
    region: process.env.VERCEL_REGION ?? "local",
    chime_fetchable: chime.length > 0 && chime.every((r) => r.ok),
    blob_configured: isBlobConfigured(),
    blob_auth_mode: blobAuthMode(),
    blob_problem: blobProblem(),
    results,
  });
}

/* ------------------------------------------------------------------ */
/* POST — store bytes the sweeper pushes                               */
/* ------------------------------------------------------------------ */

const MAX_BYTES = 8 * 1024 * 1024;

const EXTENSIONS: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/avif": "avif",
};

export async function POST(request: Request) {
  if (!authorized(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  if (!isBlobConfigured()) {
    return NextResponse.json(
      { error: blobProblem() ?? "Blob is unavailable." },
      { status: 503 },
    );
  }

  const params = new URL(request.url).searchParams;
  const key = (params.get("key") ?? "").replace(/[^A-Za-z0-9._-]/g, "").slice(0, 80);
  if (!key) {
    return NextResponse.json(
      { error: "A ?key= is required, e.g. ?key=26001340-hero" },
      { status: 400 },
    );
  }

  const contentType = (request.headers.get("content-type") ?? "").split(";")[0].trim();
  const extension = EXTENSIONS[contentType];
  if (!extension) {
    return NextResponse.json(
      { error: `Unsupported content-type "${contentType}". Send an image.` },
      { status: 415 },
    );
  }

  const body = Buffer.from(await request.arrayBuffer());
  if (body.length === 0) {
    return NextResponse.json({ error: "Empty body." }, { status: 400 });
  }
  if (body.length > MAX_BYTES) {
    return NextResponse.json(
      { error: `Image is ${body.length} bytes; the ceiling is ${MAX_BYTES}.` },
      { status: 413 },
    );
  }

  try {
    const { put } = await import("@vercel/blob");
    // No token passed: the SDK resolves OIDC (BLOB_STORE_ID +
    // VERCEL_OIDC_TOKEN) or BLOB_READ_WRITE_TOKEN on its own. OIDC
    // credentials exist only on Vercel, which is why this endpoint has to
    // be exercised against a deployment rather than a local script.
    const stored = await put(`listing-media/${key}.${extension}`, body, {
      access: "public",
      contentType,
      addRandomSuffix: true,
    });
    return NextResponse.json({
      url: stored.url,
      bytes: body.length,
      content_type: contentType,
    });
  } catch (caught) {
    console.error("Media upload failed:", caught);
    return NextResponse.json(
      { error: caught instanceof Error ? caught.message : "Upload failed" },
      { status: 500 },
    );
  }
}
