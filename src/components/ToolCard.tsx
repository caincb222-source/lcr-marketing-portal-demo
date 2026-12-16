import Link from "next/link";
import type { Service } from "@/lib/types";

/**
 * The card for a tool that does not start from a listing.
 *
 * Deliberately not ServiceCard. A flyer card sells itself on a thumbnail of
 * the artwork; a tool has no artwork to show before it is run, so a photo
 * frame here would be an empty box pretending to be a preview.
 *
 * Shared by both listing-less galleries so a card cannot start behaving
 * differently on one page than the other.
 */
export default function ToolCard({
  tool,
  verb = "Run this",
}: {
  tool: Service;
  /** What the card promises. "Run this" for a query, "Build this" for a doc. */
  verb?: string;
}) {
  const isLive = tool.status === "live";

  const body = (
    <>
      <h2 className="font-[family-name:var(--font-display)] text-lg leading-snug font-semibold text-lcr-black">
        {tool.display_name}
      </h2>
      {tool.description && (
        <p className="mt-2 text-sm text-lcr-muted">{tool.description}</p>
      )}
      <span
        className={`mt-4 inline-block text-xs font-semibold tracking-[0.14em] uppercase ${
          isLive ? "text-lcr-red" : "text-lcr-muted"
        }`}
      >
        {isLive ? `${verb} →` : "Not ready yet"}
      </span>
    </>
  );

  if (!isLive) {
    return (
      <div
        aria-disabled="true"
        className="flex flex-col border border-lcr-line bg-lcr-white p-5 opacity-60"
      >
        {body}
      </div>
    );
  }

  return (
    <Link
      href={`/request/${tool.service_id}`}
      className="flex flex-col border border-lcr-line bg-lcr-white p-5 transition hover:-translate-y-0.5 hover:border-lcr-red hover:shadow-md"
    >
      {body}
    </Link>
  );
}
