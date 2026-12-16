import "server-only";

/**
 * Rendered flyers land in Vercel Blob; the public URL becomes the request's
 * output_url so the agent can re-download it from the status page long after
 * the email is buried.
 *
 * Two auth models, both handled by @vercel/blob itself:
 *
 *   - **OIDC** (what a currently-connected store uses). Vercel injects
 *     BLOB_STORE_ID and a short-lived VERCEL_OIDC_TOKEN into deployed
 *     functions; the SDK resolves them with no token of ours involved. These
 *     credentials exist ONLY on Vercel, so anything exercising this path has
 *     to run against a deployment, never from a local script.
 *   - **BLOB_READ_WRITE_TOKEN**, the older long-lived token, still supported.
 *
 * Storage stays optional at runtime. With neither available the upload reports
 * unavailable rather than throwing, and the fulfillment route falls back to
 * attaching the PNG to the emails. A missing env var should not turn into a
 * failed request.
 */

export type StoredFlyer =
  | { stored: true; url: string; bytes: number }
  | { stored: false; reason: string };

/** Latin-1 check: these values end up in headers, where anything else throws. */
function badCharacter(value: string): { index: number; code: number } | null {
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i);
    if (code > 255) return { index: i, code };
  }
  return null;
}

/**
 * Why Blob can't be used, or null if it can.
 *
 * A credential that is set but not header-safe is worse than one that is
 * missing: it sails past a truthiness check and then fails deep inside the SDK
 * with "Cannot convert argument to a ByteString", which names no variable and
 * reads like a rendering bug. (Not hypothetical — placeholder text got pasted
 * in as a token once.) Catching it here routes the request to the attachment
 * fallback with the real reason in notes.
 */
export function blobProblem(): string | null {
  const storeId = (process.env.BLOB_STORE_ID ?? "").trim();
  const readWrite = (process.env.BLOB_READ_WRITE_TOKEN ?? "").trim();

  if (storeId) {
    const bad = badCharacter(storeId);
    if (bad) {
      return `BLOB_STORE_ID is not a valid value (character ${bad.code} at index ${bad.index}) — it looks like the wrong text was pasted in`;
    }
    // The OIDC token is injected per-invocation and is absent at build time,
    // so its presence is not required here — only the store binding is.
    return null;
  }

  if (readWrite) {
    const bad = badCharacter(readWrite);
    if (bad) {
      return `BLOB_READ_WRITE_TOKEN is not a valid header value (character ${bad.code} at index ${bad.index}) — it looks like the wrong text was pasted in`;
    }
    return null;
  }

  return "No Blob credentials: connect a Blob store (injects BLOB_STORE_ID for OIDC) or set BLOB_READ_WRITE_TOKEN";
}

export function isBlobConfigured(): boolean {
  return blobProblem() === null;
}

/** Which auth path is in play, for diagnostics. */
export function blobAuthMode(): "oidc" | "read_write_token" | "none" {
  if ((process.env.BLOB_STORE_ID ?? "").trim()) return "oidc";
  if ((process.env.BLOB_READ_WRITE_TOKEN ?? "").trim()) return "read_write_token";
  return "none";
}

/** Output formats the renderers produce. */
export type StoredFormat = "png" | "pdf";

const CONTENT_TYPES: Record<StoredFormat, string> = {
  png: "image/png",
  pdf: "application/pdf",
};

export async function storeFlyer(
  requestId: string,
  serviceId: string,
  variant: string,
  bytes: Buffer,
  format: StoredFormat = "png",
): Promise<StoredFlyer> {
  const problem = blobProblem();
  if (problem) return { stored: false, reason: problem };

  try {
    const { put } = await import("@vercel/blob");
    // No token passed on purpose: the SDK resolves OIDC (BLOB_STORE_ID +
    // VERCEL_OIDC_TOKEN) or BLOB_READ_WRITE_TOKEN by itself, in that order.
    //
    // addRandomSuffix keeps a re-render from overwriting the copy already
    // emailed out, so an approved link never changes under Bob's feet.
    const result = await put(
      `flyers/${requestId}-${serviceId}-${variant}.${format}`,
      bytes,
      {
        access: "public",
        contentType: CONTENT_TYPES[format],
        addRandomSuffix: true,
      },
    );
    return { stored: true, url: result.url, bytes: bytes.length };
  } catch (caught) {
    const reason = caught instanceof Error ? caught.message : String(caught);
    console.error("Blob upload failed:", reason);
    return { stored: false, reason };
  }
}
