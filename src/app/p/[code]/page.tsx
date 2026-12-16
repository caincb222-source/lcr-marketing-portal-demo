import type { Metadata } from "next";
import Image from "next/image";
import { notFound } from "next/navigation";
import { BRAND } from "@/lib/brand";
import { findAgent } from "@/lib/data";
import { buildPacketData, type PacketData } from "@/lib/packets/data";
import { findPresentation } from "@/lib/presentations/data";
import PresentationPing from "@/components/PresentationPing";
import { isSheetConfigured } from "@/lib/sheets";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Your listing, and what we would do with it",
  robots: { index: false, follow: false },
};

type Params = { params: Promise<{ code: string }> };

const BROKER_NAME = "Leslie Cain";

/**
 * Mirrors roleLine on the public listing page and buildAgent in the flyers:
 * 535.155(d)(3),(4),(7) reserve "Broker" for Leslie, and inventing a title for
 * anybody else is exactly what those subsections prohibit.
 */
function roleLine(agentName: string): string {
  return agentName.trim() === BROKER_NAME ? "Broker" : BRAND.company;
}

function money(value: number | null): string {
  if (value === null) return "";
  return value.toLocaleString("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 0,
  });
}

function prettyDate(iso: string): string {
  const at = Date.parse(iso);
  if (!Number.isFinite(at)) return "";
  return new Date(at).toLocaleDateString("en-US", {
    month: "long",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  });
}

function Panel({
  eyebrow,
  title,
  children,
}: {
  eyebrow?: string;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section className="mt-14">
      {eyebrow && (
        <p className="text-[12pt] font-semibold tracking-[0.14em] text-lcr-red uppercase">
          {eyebrow}
        </p>
      )}
      <h2 className="lcr-rule mt-2 font-[family-name:var(--font-display)] text-2xl font-semibold text-lcr-black">
        {title}
      </h2>
      <div className="mt-5">{children}</div>
    </section>
  );
}

/**
 * One side of our own closings.
 *
 * A suppressed side prints the reason instead of a number, and never a number
 * from a neighbouring band or town. The whole value of showing a seller our own
 * figures is that they are ours and they are real; the moment one is padded,
 * none of them are worth anything.
 */
function Side({
  side,
  windowMonths,
}: {
  side: PacketData["closings"]["seller"];
  windowMonths: number;
}) {
  return (
    <div className="border border-lcr-line bg-lcr-white p-5">
      <p className="text-[12pt] font-semibold tracking-[0.1em] text-lcr-black uppercase">
        {side.label}
      </p>
      <p className="mt-3 font-[family-name:var(--font-display)] text-4xl text-lcr-black">
        {side.count}
      </p>
      <p className="text-sm text-lcr-muted">
        {side.count === 1 ? "closing" : "closings"} in the last {windowMonths}{" "}
        months
      </p>

      {side.suppressed ? (
        <p className="mt-4 text-sm text-lcr-ink">
          {side.reason ??
            "Too few to draw a median from, so we are not printing one."}
        </p>
      ) : (
        <ul className="mt-4 space-y-1 text-sm text-lcr-ink">
          {side.medianSoldPrice !== null && (
            <li>
              Median sold price{" "}
              <span className="font-semibold text-lcr-black">
                {money(side.medianSoldPrice)}
              </span>
            </li>
          )}
          {side.low !== null && side.high !== null && (
            <li>
              Range {money(side.low)} to {money(side.high)}
            </li>
          )}
          {side.typicalSqft !== null && (
            <li>Typically about {side.typicalSqft.toLocaleString("en-US")} sq ft</li>
          )}
        </ul>
      )}
    </div>
  );
}

export default async function PresentationPage({ params }: Params) {
  const { code } = await params;
  if (!isSheetConfigured()) notFound();

  const record = await findPresentation(code);
  if (!record) notFound();

  let data: PacketData;
  try {
    data = await buildPacketData({
      sellerName: record.seller_name,
      propertyAddress: record.address,
      town: record.town,
      bandLabel: record.band_label,
    });
  } catch (caught) {
    // A band or town we can no longer resolve means we cannot show honest
    // numbers, and a presentation with invented ones is worse than none.
    console.error("Building a listing presentation failed:", caught);
    notFound();
  }

  const agent = await findAgent(record.created_by).catch(() => null);
  const who = agent?.agent_name || record.created_by;
  const totals = data.closings;

  return (
    <div className="mx-auto w-full max-w-2xl pb-8">
      <PresentationPing code={record.code} />

      <p className="text-[12pt] font-semibold tracking-[0.14em] text-lcr-red uppercase">
        Prepared for {record.seller_name || "you"}
      </p>
      <h1 className="lcr-rule mt-2 font-[family-name:var(--font-display)] text-3xl font-semibold text-lcr-black sm:text-4xl">
        {record.address || record.town}
      </h1>
      <p className="mt-3 max-w-prose text-lcr-ink">
        Everything below is either something this brokerage demonstrably does or
        a number out of our own closed transactions. There is nothing in it we
        could not show you the receipts for.
      </p>

      {agent && (
        <div className="mt-8 flex items-center gap-4 border-t border-lcr-line pt-6">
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
            <p className="font-semibold text-lcr-black">{who}</p>
            <p className="text-[12pt] text-lcr-muted">{roleLine(who)}</p>
            {agent.phone && (
              <p className="text-[12pt]">
                <a className="underline" href={`tel:${agent.phone}`}>
                  {agent.phone}
                </a>
              </p>
            )}
          </div>
        </div>
      )}

      <Panel
        eyebrow="What your listing gets"
        title={`${data.assets.length} pieces of marketing, built for this house`}
      >
        <p className="max-w-prose text-lcr-ink">
          Not a description of what we might do. This is the list our own system
          produces, read off it as you load this page — if a piece were
          discontinued tomorrow it would disappear from here too.
        </p>
        <ul className="mt-5 divide-y divide-lcr-line border border-lcr-line bg-lcr-white px-5">
          {data.assets.map((asset) => (
            <li key={asset.name} className="py-4">
              <p className="font-semibold text-lcr-black">{asset.name}</p>
              {asset.description && (
                <p className="mt-1 text-sm text-lcr-ink">{asset.description}</p>
              )}
              {asset.variants.length > 1 && (
                <p className="mt-1 text-xs text-lcr-muted">
                  {asset.variants.length} designs to choose from
                </p>
              )}
            </li>
          ))}
        </ul>
      </Panel>

      <Panel
        eyebrow={`${record.town} · ${data.bandLabel}`}
        title="What we have actually done here"
      >
        <p className="max-w-prose text-lcr-ink">
          Our own closings in your town and your price range, over the last{" "}
          {totals.windowMonths} months. Where there are too few sales to say
          anything honest, we say that instead of showing you a number.
        </p>
        <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Side side={totals.seller} windowMonths={totals.windowMonths} />
          <Side side={totals.buyer} windowMonths={totals.windowMonths} />
        </div>
        <p className="mt-4 text-xs text-lcr-muted">
          {/* The two sides overlap where LCR held both ends, so they must never
              be added together and presented as a deal count. */}
          Listed and sold, and buyer-side, counted separately — we held both ends
          of {totals.overlap} of these, so the two figures are not meant to be
          added. Figures as of {prettyDate(data.generatedOn)}.
        </p>
      </Panel>

      <div className="mt-14 border-t border-lcr-line pt-5 text-[12pt] text-lcr-muted">
        <p>
          <span className="font-semibold tracking-[0.08em] text-lcr-black uppercase">
            {BRAND.company}
          </span>
          <span className="mx-2">&middot;</span>
          Equal Housing Opportunity
        </p>
        {/* 531.20(b)(1): the completed IABS notice, in front of a consumer at
            the point they are being asked to consider representation. */}
        <p className="mt-2">
          <a className="underline" href={BRAND.iabsUrl}>
            Information About Brokerage Services
          </a>
        </p>
      </div>
    </div>
  );
}
