import "server-only";
import type { StoredFormat } from "@/lib/blob";

/**
 * One rendered file belonging to one request.
 *
 * Most requests produce exactly one file. The social pack produces three, which
 * is the only reason anything downstream of the renderer works on a list rather
 * than a single Buffer.
 */
export type RenderedFile = {
  /**
   * Unique within a request. Becomes part of the blob key and of the filename,
   * so "v2" for a flyer and "square" / "story" / "og" for the social pack.
   */
  slot: string;
  filename: string;
  bytes: Buffer;
  format: StoredFormat;
};

/**
 * The Sheet gives a request one output_url cell, so several URLs share it.
 *
 * Newline-separated rather than comma-separated: a Blob URL can legitimately
 * contain a comma, and never contains whitespace.
 */
export function packUrls(urls: string[]): string {
  return urls.filter(Boolean).join("\n");
}

/** Reads back what packUrls wrote. Tolerates a single URL from before this existed. */
export function unpackUrls(value: string): string[] {
  return String(value || "")
    .split(/\s+/)
    .map((part) => part.trim())
    .filter(Boolean);
}

/**
 * Attachment filename for a stored URL.
 *
 * Blob keys already carry the request id, the service and the slot, so the
 * stored name is the good one. Falls back when the URL is opaque.
 */
export function filenameFromUrl(url: string, fallback: string): string {
  try {
    const name = new URL(url).pathname.split("/").pop() || "";
    const decoded = decodeURIComponent(name);
    return /\.[A-Za-z0-9]{2,4}$/.test(decoded) ? decoded : fallback;
  } catch {
    return fallback;
  }
}
