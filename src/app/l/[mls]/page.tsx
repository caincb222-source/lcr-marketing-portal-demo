import type { Metadata } from "next";
import Image from "next/image";
import { notFound } from "next/navigation";
import { BRAND } from "@/lib/brand";
import { findAgent, findPublicListing, formatPrice } from "@/lib/data";
import type { Listing, SoldListing } from "@/lib/types";

/**
 * Public listing page - the thing a yard-sign QR code points at.
 *
 * This page is an ADVERTISEMENT under 22 TAC 535.155(a), not an internal tool,
 * and two rules shape the whole file:
 *
 *   (d)(14) an ad offering a listed property must stop within 10 days of the
 *           listing agreement ending;
 *   (d)(15) an ad running 10+ days after closing must show current status.
 *
 * We do not hold a listing-agreement end date - nothing in the feed carries
 * one (checked 2026-08-26). Bob's call was to drive the page off the feed
 * instead: Lofty is fed by GTAR, so a listing whose agreement ended leaves
 * Lofty, the sweeper drops it, and this page stops offering it.
 *
 * That is sound as long as the feed is actually current, which is why
 * synced_at exists. A sweep that has not run in STALE_AFTER_DAYS means we can
 * no longer claim this listing is on the market, so the page stops offering
 * it rather than guessing. Seven days leaves three days of margin inside the
 * ten-day window.
 *
 * The page therefore has exactly three outcomes, and rendering the listing is
 * the one that has to earn its way past both checks.
 */

export const dynamic = "force-dynamic";

/** Days after the last successful sync before we stop vouching for a listing. */
const STALE_AFTER_DAYS = 7;

const BROKER_NAME = "Leslie Cain";

/**
 * Mirrors buildAgent in flyers/data.ts: 535.155(d)(3),(4),(7) reserve "Broker"
 * for Leslie, and inventing a title for anyone else is exactly what those
 * subsections prohibit, so everyone else carries the brokerage name instead.
 */
function roleLine(agentName: string): string {
  return agentName.trim() === BROKER_NAME ? "Broker" : BRAND.company;
}

function daysSince(iso: string): number | null {
  const at = Date.parse(iso);
  if (Number.isNaN(at)) return null;
  return (Date.now() - at) / 86_400_000;
}

/**
 * A blank stamp is treated as stale, not as fresh. Rows written before
 * synced_at existed cannot vouch for themselves, and the safe reading of an
 * unknown is that we do not know this is still listed.
 */
function isFresh(record: Listing | SoldListing): boolean {
  const age = daysSince((record.synced_at ?? "").trim());
  return age !== null && age <= STALE_AFTER_DAYS;
}

function prettyDate(iso: string): string {
  const at = Date.parse(iso);
  if (Number.isNaN(at)) return "";
  return new Date(at).toLocaleDateString("en-US", {
    month: "long",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  });
}

type Params = { params: Promise<{ mls: string }> };

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { mls } = await params;
  const found = await findPublicListing(mls);
  if (!found) return { title: "Listing not available", robots: { index: false } };

  const { record } = found;
  const where = [record.city, record.state].filter(Boolean).join(", ");
  return {
    title: `${record.address} · ${where}`,
    description: (record.description ?? "").trim().slice(0, 155) || undefined,
    /* Off-market pages must not linger in search results after the listing is
       gone - that is the (d)(14) failure mode with a longer tail. */
    robots:
      found.source === "active" && isFresh(record)
        ? undefined
        : { index: false, follow: false },
  };
}

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <div className="mx-auto w-full max-w-2xl px-5 py-10 sm:px-6">{children}</div>
  );
}

/**
 * 535.155(b)(1): every advertisement carries the broker's name. The page sits
 * inside the portal layout, which already prints it in the footer alongside
 * the IABS and Consumer Protection links - this repeats it in the body so the
 * page stands on its own if it is ever printed or screenshotted.
 */
function BrokerLine() {
  return (
    <p className="mt-10 border-t border-lcr-line pt-5 text-[12pt] text-lcr-muted">
      <span className="font-semibold tracking-[0.08em] text-lcr-black uppercase">
        {BRAND.company}
      </span>
      <span className="mx-2">&middot;</span>
      Equal Housing Opportunity
    </p>
  );
}

function OffMarket({ address }: { address?: string }) {
  return (
    <Shell>
      <h1 className="lcr-rule font-[family-name:var(--font-display)] text-2xl font-semibold text-lcr-black sm:text-3xl">
        This listing is no longer being advertised
      </h1>
      {address ? <p className="mt-4 text-lcr-ink">{address}</p> : null}
      <p className="mt-4 max-w-xl text-lcr-ink">
        It may have sold, gone under contract, or come off the market. For what
        is available now, reach {BRAND.company} at{" "}
        <a className="underline" href={`https://${BRAND.website}`}>
          {BRAND.website}
        </a>
        .
      </p>
      <BrokerLine />
    </Shell>
  );
}

export default async function ListingPage({ params }: Params) {
  const { mls } = await params;
  const found = await findPublicListing(mls);

  /* Never listed with us, or aged out of the sold window entirely. Nothing to
     say about a property we hold no record of. */
  if (!found) notFound();

  const { source, record } = found;

  /* (d)(15): closed sales stay visible, but only ever as sold - the page never
     carries a price we are no longer offering it at. */
  if (source === "sold") {
    const sold = record as SoldListing;
    const when = prettyDate((sold.sold_date ?? "").trim());
    return (
      <Shell>
        <p className="text-[12pt] font-semibold tracking-[0.14em] text-lcr-red uppercase">
          Sold{when ? ` · ${when}` : ""}
        </p>
        <h1 className="lcr-rule mt-2 font-[family-name:var(--font-display)] text-2xl font-semibold text-lcr-black sm:text-3xl">
          {record.address}
        </h1>
        <p className="mt-2 text-lcr-ink">
          {[record.city, record.state].filter(Boolean).join(", ")}
        </p>
        <p className="mt-6 max-w-xl text-lcr-ink">
          This home has closed and is no longer for sale. {BRAND.company}{" "}
          represented one of the parties in the transaction.
        </p>
        <BrokerLine />
      </Shell>
    );
  }

  /* (d)(14) via the freshness gate: if we cannot show the feed still carried
     this listing recently, we stop offering it. */
  if (!isFresh(record)) return <OffMarket address={record.address} />;

  const listing = record as Listing;
  const status = (listing.status ?? "").trim();
  const pending = /pend|contract|option/i.test(status);
  const price = formatPrice(listing.list_price ?? "");
  const agentName = (listing.agent ?? "").trim();
  const agent = agentName ? await findAgent(agentName) : null;

  const photos = [listing.hero_photo, listing.photo_2, listing.photo_3]
    .map((url) => (url ?? "").trim())
    .filter(Boolean);

  const facts: string[] = [];
  if ((listing.beds ?? "").trim()) facts.push(`${listing.beds} bd`);
  if ((listing.baths ?? "").trim()) facts.push(`${listing.baths} ba`);
  if ((listing.sqft ?? "").trim()) facts.push(`${listing.sqft} sq ft`);
  /* Land has no beds or baths, so acreage is the only fact worth printing. */
  if (facts.length === 0 && (listing.lot_size ?? "").trim()) {
    facts.push(`${listing.lot_size} acres`);
  }
  if ((listing.property_type ?? "").trim()) facts.push(listing.property_type);

  return (
    <Shell>
      {pending ? (
        <p className="text-[12pt] font-semibold tracking-[0.14em] text-lcr-red uppercase">
          {status}
        </p>
      ) : null}

      <h1 className="lcr-rule mt-2 font-[family-name:var(--font-display)] text-2xl font-semibold text-lcr-black sm:text-3xl">
        {listing.address}
      </h1>
      <p className="mt-2 text-lcr-ink">
        {[listing.city, listing.state, listing.zip].filter(Boolean).join(", ")}
      </p>

      {price ? (
        <p className="mt-4 font-[family-name:var(--font-display)] text-3xl text-lcr-black">
          {price}
        </p>
      ) : null}

      {facts.length > 0 ? (
        <p className="mt-2 text-[12pt] text-lcr-muted">{facts.join(" · ")}</p>
      ) : null}

      {photos.length > 0 ? (
        <div className="mt-8 grid grid-cols-1 gap-3 sm:grid-cols-2">
          {photos.map((url, index) => (
            <div
              key={url}
              className={`relative aspect-[4/3] overflow-hidden border border-lcr-line ${
                index === 0 ? "sm:col-span-2" : ""
              }`}
            >
              <Image
                src={url}
                alt=""
                fill
                sizes="(min-width: 640px) 42rem, 100vw"
                className="object-cover"
                unoptimized
              />
            </div>
          ))}
        </div>
      ) : null}

      {(listing.description ?? "").trim() ? (
        <p className="mt-8 leading-relaxed whitespace-pre-line text-lcr-ink">
          {listing.description}
        </p>
      ) : null}

      {agent ? (
        <div className="mt-10 flex items-center gap-4 border-t border-lcr-line pt-6">
          {agent.headshot_url ? (
            <Image
              src={agent.headshot_url}
              alt=""
              width={64}
              height={64}
              className="h-16 w-16 rounded-full object-cover"
              unoptimized
            />
          ) : null}
          <div>
            <p className="font-semibold text-lcr-black">{agent.agent_name}</p>
            <p className="text-[12pt] text-lcr-muted">
              {roleLine(agent.agent_name)}
            </p>
            {agent.phone ? (
              <p className="text-[12pt]">
                <a className="underline" href={`tel:${agent.phone}`}>
                  {agent.phone}
                </a>
              </p>
            ) : null}
          </div>
        </div>
      ) : null}

      <BrokerLine />
    </Shell>
  );
}
