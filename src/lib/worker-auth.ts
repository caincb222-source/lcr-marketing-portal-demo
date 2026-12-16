import "server-only";
import { timingSafeEqual } from "node:crypto";

/**
 * Shared-secret auth for the internal worker API under /api/internal/*.
 *
 * The scheduled fulfillment worker calls these routes with
 * `Authorization: Bearer <INTERNAL_WORKER_TOKEN>` instead of touching the
 * Google service-account credentials directly -- the Sheets credentials never
 * leave this server. This token is a purpose-built value for this one
 * integration, unrelated to the Google key, and freely rotatable by changing
 * the Vercel env var (no Google Cloud Console visit required).
 */
export function checkWorkerAuth(request: Request): boolean {
    const expected = process.env.INTERNAL_WORKER_TOKEN ?? "";
    if (!expected) return false;

  const header = request.headers.get("authorization") ?? "";
    const prefix = "Bearer ";
    if (!header.startsWith(prefix)) return false;

  const provided = header.slice(prefix.length);
    const a = Buffer.from(provided);
    const b = Buffer.from(expected);
    if (a.length !== b.length) return false;
    return timingSafeEqual(a, b);
}
