import ServiceCard from "@/components/ServiceCard";
import NotConnected from "@/components/NotConnected";
import { getVisibleServices } from "@/lib/data";
import { isFlyerService } from "@/lib/tabs";
import { BRAND } from "@/lib/brand";
import type { Service } from "@/lib/types";

export const dynamic = "force-dynamic";

export default async function GalleryPage() {
  let services: Service[] = [];
  let error: string | null = null;

  try {
    services = await getVisibleServices();
  } catch (caught) {
    error = caught instanceof Error ? caught.message : String(caught);
  }

  if (error) return <NotConnected detail={error} />;

  /* Which gallery a service belongs to is decided in src/lib/tabs.ts, because
     three pages and the nav all have to agree about it. Without that filter a
     brief maker would show up on two pages and an agent would have no way to
     tell which gallery they were actually looking at. */
  const flyers = services.filter(isFlyerService);

  const liveCount = flyers.filter(
    (service) => service.status === "live",
  ).length;

  return (
    <>
      <section>
        <h1 className="lcr-rule font-[family-name:var(--font-display)] text-2xl leading-tight font-semibold text-lcr-black sm:text-3xl">
          Flyer Fill Outs
        </h1>
        <p className="mt-4 max-w-xl text-lcr-ink">
          Choose a piece below, tell us which listing it&apos;s for, and
          it&apos;ll land in your inbox — already on brand, already filled in
          with the listing&apos;s real details. No back and forth.
        </p>

        {/* 22 TAC 531.20(b)(1) and 531.18(b)(2) want these on the homepage of
            each business website, in a readily noticeable place, at 10pt or
            larger - we use 12pt, which satisfies both label forms and lands
            ahead of the proposed amendment. They are repeated in the footer,
            but they live here too:
            TREC has proposed barring footer-only placement, and a link nobody
            scrolls to is not readily noticeable either way. Do not hide these
            behind a menu, a modal, or a route of their own. */}
        <p className="mt-6 text-[12pt] text-lcr-muted">
          <a
            className="underline underline-offset-2 hover:text-lcr-red"
            href={BRAND.iabsUrl}
            target="_blank"
            rel="noreferrer"
          >
            Texas Real Estate Commission Information About Brokerage Services
          </a>
          <span className="mx-2">&middot;</span>
          <a
            className="underline underline-offset-2 hover:text-lcr-red"
            href="https://www.trec.texas.gov/sites/default/files/pdf-forms/CN%201-5_0.pdf"
            target="_blank"
            rel="noreferrer"
          >
            Texas Real Estate Commission Consumer Protection Notice
          </a>
        </p>
      </section>

      {flyers.length === 0 ? (
        <p className="mt-8 border border-lcr-line bg-lcr-white p-6 text-lcr-muted">
          Nothing here yet. The marketing desk is still stocking the shelves.
        </p>
      ) : (
        <section className="mt-8 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {flyers.map((service, index) => (
            <ServiceCard key={service.service_id} service={service} index={index} />
          ))}
        </section>
      )}

      {liveCount > 0 && (
        <p className="mt-8 text-sm text-lcr-muted">
          More on the way. If there&apos;s something you keep wishing existed,
          tell the marketing desk — that&apos;s how things end up on this page.
        </p>
      )}

      <p className="sr-only">{BRAND.taglineFull}</p>
    </>
  );
}
