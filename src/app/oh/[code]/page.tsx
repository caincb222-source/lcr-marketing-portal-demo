import type { Metadata } from "next";
import Image from "next/image";
import { BRAND } from "@/lib/brand";
import { findAgent, findPublicListing, formatPrice } from "@/lib/data";
import { findOpenHouse, isSignInOpen } from "@/lib/openhouse/data";
import OpenHouseSignIn from "@/components/OpenHouseSignIn";
import { isSheetConfigured } from "@/lib/sheets";
import type { Listing } from "@/lib/types";

export const dynamic = "force-dynamic";

/* Never indexed. robots.ts already disallows the whole host; this is the second
   lock, for a crawler that ignores it. A sign-in page turning up in a search
   for the address would be a bad look and a worse privacy story. */
export const metadata: Metadata = {
  title: "Open house sign-in",
  robots: { index: false, follow: false },
};

type Params = { params: Promise<{ code: string }> };

function Shell({ children }: { children: React.ReactNode }) {
  return <div className="mx-auto w-full max-w-xl">{children}</div>;
}

/**
 * 535.155(b)(1): every advertisement carries the broker's name. This page shows
 * a property and collects contact details on the strength of it, so it is an
 * advertisement, and it says so on its own face rather than relying on the
 * portal footer alone.
 */
function BrokerLine() {
  return (
    <div className="mt-10 border-t border-lcr-line pt-5 text-[12pt] text-lcr-muted">
      <p>
        <span className="font-semibold tracking-[0.08em] text-lcr-black uppercase">
          {BRAND.company}
        </span>
        <span className="mx-2">&middot;</span>
        Equal Housing Opportunity
      </p>
      {/* 531.20(b)(1): the completed IABS notice, put in front of a consumer at
          the first substantive communication rather than buried. */}
      <p className="mt-2">
        <a className="underline" href={BRAND.iabsUrl}>
          Information About Brokerage Services
        </a>
      </p>
    </div>
  );
}

function Closed({ address }: { address?: string }) {
  return (
    <Shell>
      <h1 className="lcr-rule font-[family-name:var(--font-display)] text-2xl font-semibold text-lcr-black sm:text-3xl">
        This sign-in has closed
      </h1>
      {address ? <p className="mt-4 text-lcr-ink">{address}</p> : null}
      <p className="mt-4 text-lcr-ink">
        Thank you for stopping by. For what is available now, {BRAND.company} is
        at{" "}
        <a className="underline" href={`https://${BRAND.website}`}>
          {BRAND.website}
        </a>
        .
      </p>
      <BrokerLine />
    </Shell>
  );
}

export default async function OpenHouseSignInPage({ params }: Params) {
  const { code } = await params;

  if (!isSheetConfigured()) return <Closed />;

  const house = await findOpenHouse(code);
  if (!house) return <Closed />;
  if (!isSignInOpen(house)) return <Closed address={house.address} />;

  const [host, found] = await Promise.all([
    findAgent(house.created_by).catch(() => null),
    findPublicListing(house.mls_id).catch(() => null),
  ]);

  const listing =
    found && found.source === "active" ? (found.record as Listing) : null;
  const photo = (listing?.hero_photo ?? "").trim();
  const price = formatPrice(listing?.list_price ?? "");

  const facts: string[] = [];
  if ((listing?.beds ?? "").trim()) facts.push(`${listing?.beds} bd`);
  if ((listing?.baths ?? "").trim()) facts.push(`${listing?.baths} ba`);
  if ((listing?.sqft ?? "").trim()) facts.push(`${listing?.sqft} sq ft`);

  return (
    <Shell>
      <p className="text-[12pt] font-semibold tracking-[0.14em] text-lcr-red uppercase">
        Open house
      </p>
      <h1 className="lcr-rule mt-2 font-[family-name:var(--font-display)] text-2xl font-semibold text-lcr-black sm:text-3xl">
        {house.address}
      </h1>
      <p className="mt-2 text-lcr-ink">{house.city}</p>

      {photo ? (
        <div className="relative mt-6 aspect-[4/3] overflow-hidden border border-lcr-line">
          <Image
            src={photo}
            alt=""
            fill
            sizes="(min-width: 640px) 36rem, 100vw"
            className="object-cover"
            unoptimized
          />
        </div>
      ) : null}

      {price || facts.length ? (
        <p className="mt-4 text-[12pt] text-lcr-muted">
          {[price, facts.join(" · ")].filter(Boolean).join("  ·  ")}
        </p>
      ) : null}

      <p className="mt-6 text-lcr-ink">
        {host?.agent_name || house.created_by} is hosting today. Signing in lets
        them know you came by, and takes about twenty seconds.
      </p>

      <div className="mt-6">
        <OpenHouseSignIn
          code={house.code}
          agentName={host?.agent_name || house.created_by}
          agentPhone={host?.phone ?? ""}
        />
      </div>

      <BrokerLine />
    </Shell>
  );
}
