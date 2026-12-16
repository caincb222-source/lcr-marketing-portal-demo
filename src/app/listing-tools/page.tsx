import Link from "next/link";
import NotConnected from "@/components/NotConnected";
import ToolCard from "@/components/ToolCard";
import { getVisibleServices } from "@/lib/data";
import { isListingTool } from "@/lib/tabs";
import type { Service } from "@/lib/types";

export const dynamic = "force-dynamic";

/**
 * Listing Tools: what an agent takes to a seller before there is a listing.
 *
 * Separate from Data Tools on purpose. Both start from something other than a
 * listing, but they point in opposite directions -- a market brief answers a
 * lead's question out of the archive, while everything here is addressed to
 * one seller about one house that is not on the market yet.
 */
export default async function ListingToolsPage() {
  let services: Service[] = [];
  let error: string | null = null;

  try {
    services = await getVisibleServices();
  } catch (caught) {
    error = caught instanceof Error ? caught.message : String(caught);
  }

  if (error) return <NotConnected detail={error} />;

  const tools = services.filter(isListingTool);

  return (
    <>
      <section>
        <h1 className="lcr-rule font-[family-name:var(--font-display)] text-2xl leading-tight font-semibold text-lcr-black sm:text-3xl">
          Listing Tools
        </h1>
        <p className="mt-4 max-w-xl text-lcr-ink">
          For the conversation before the sign goes up. You give us the seller,
          the address and roughly what you expect it to list for; we build the
          document and it lands in your inbox.
        </p>
        <p className="mt-3 max-w-xl text-sm text-lcr-muted">
          Nothing in these promises anything we cannot show a seller. The
          marketing list is read off this portal, and the numbers come out of our
          own closed transactions.
        </p>
      </section>

      {/* Not a service card: this one is not built and emailed, it is a link
          you send that rebuilds itself every time the seller opens it. */}
      <section className="mt-8 border border-lcr-line bg-lcr-white p-6">
        <h2 className="font-[family-name:var(--font-display)] text-xl font-semibold text-lcr-black">
          Listing Presentation
        </h2>
        <p className="mt-2 max-w-prose text-sm text-lcr-ink">
          The same argument as the packet, as a page you send rather than a file
          you attach — and it tells you when the seller opened it.
        </p>
        <Link
          href="/listing-presentation"
          className="mt-5 inline-block border border-lcr-line px-5 py-3 text-xs font-semibold tracking-[0.14em] text-lcr-black uppercase hover:bg-lcr-red-tint"
        >
          Make a link
        </Link>
      </section>

      {tools.length === 0 ? (
        <p className="mt-8 border border-lcr-line bg-lcr-white p-6 text-lcr-muted">
          Nothing here yet. The first one is on its way.
        </p>
      ) : (
        <section className="mt-8 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {tools.map((tool) => (
            <ToolCard key={tool.service_id} tool={tool} verb="Build this" />
          ))}
        </section>
      )}
    </>
  );
}
