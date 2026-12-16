import NotConnected from "@/components/NotConnected";
import ToolCard from "@/components/ToolCard";
import { getVisibleServices } from "@/lib/data";
import { isDataTool } from "@/lib/tabs";
import type { Service } from "@/lib/types";

export const dynamic = "force-dynamic";

/**
 * Data Tools: the half of the portal that answers a question from our own
 * records rather than filling a template from a listing.
 *
 * Which gallery a service lands in is decided in one place, src/lib/tabs.ts,
 * because three pages and the nav all have to agree about it.
 */
export default async function DataToolsPage() {
  let services: Service[] = [];
  let error: string | null = null;

  try {
    services = await getVisibleServices();
  } catch (caught) {
    error = caught instanceof Error ? caught.message : String(caught);
  }

  if (error) return <NotConnected detail={error} />;

  const tools = services.filter(isDataTool);

  return (
    <>
      <section>
        <h1 className="lcr-rule font-[family-name:var(--font-display)] text-2xl leading-tight font-semibold text-lcr-black sm:text-3xl">
          Data Tools
        </h1>
        <p className="mt-4 max-w-xl text-lcr-ink">
          These don&apos;t start from a listing. They start from a question — a
          town, a price range — and answer it from Leslie Cain Realty&apos;s own
          closed transactions. Same as the flyers: you ask, it lands in your
          inbox.
        </p>
        <p className="mt-3 max-w-xl text-sm text-lcr-muted">
          Everything these produce is drawn from our own book of business, not a
          scrape of the full MLS, and every piece says so on its face.
        </p>
      </section>

      {tools.length === 0 ? (
        <p className="mt-8 border border-lcr-line bg-lcr-white p-6 text-lcr-muted">
          Nothing here yet. The first tool is on its way.
        </p>
      ) : (
        <section className="mt-8 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {tools.map((tool) => (
            <ToolCard key={tool.service_id} tool={tool} />
          ))}
        </section>
      )}
    </>
  );
}
