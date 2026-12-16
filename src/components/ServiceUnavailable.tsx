import Link from "next/link";
import type { Service } from "@/lib/types";

/**
 * The gate for a service that isn't `live` — or a service_id that doesn't
 * exist at all.
 *
 * Extracted so the request form and the template gallery show agents exactly
 * the same thing. Deliberately not a 404: agents reach these URLs from stale
 * links and by guessing, and "we haven't built it yet" is more useful than
 * "not found".
 */
export default function ServiceUnavailable({
  service,
}: {
  service: Service | null;
}) {
  return (
    <div className="border border-lcr-line bg-lcr-white p-6">
      <h1 className="lcr-rule font-[family-name:var(--font-display)] text-xl font-semibold text-lcr-black">
        {service
          ? `${service.display_name} isn't ready yet`
          : "We don't have that one"}
      </h1>
      <p className="mt-4 text-lcr-ink">
        {service
          ? "It's on the list — we just haven't built the template yet. Check back soon."
          : "That link doesn't match anything in the studio. It may have moved."}
      </p>
      <Link
        href="/"
        className="mt-6 inline-block bg-lcr-red px-5 py-3 text-sm font-semibold tracking-[0.12em] text-lcr-white uppercase hover:bg-lcr-red-dark"
      >
        Back to the gallery
      </Link>
    </div>
  );
}
