import Link from "next/link";
import RequestForm from "@/components/RequestForm";
import NotConnected from "@/components/NotConnected";
import ServiceUnavailable from "@/components/ServiceUnavailable";
import { getServices } from "@/lib/data";
import { briefLabel, getBriefs } from "@/lib/briefs/data";
import { bandOptions, townOptions } from "@/lib/packets/data";
import { guideTowns } from "@/lib/guides/data";
import {
  DEFAULT_VARIANT,
  TEMPLATE_VARIANTS,
  isValidVariant,
  type ServiceId,
} from "@/lib/templates/registry";
import type { Service } from "@/lib/types";

export const dynamic = "force-dynamic";

type Props = {
  params: Promise<{ service_id: string }>;
  searchParams: Promise<{ variant?: string }>;
};

export async function generateMetadata({ params }: Props) {
  const { service_id } = await params;
  return { title: `Request · ${service_id}` };
}

/** The services whose town picker is filled from the Briefs tab. */
const BRIEF_TOWN_SERVICES = ["area_guide", "relocation_guide", "cost_to_own"];

export default async function RequestPage({ params, searchParams }: Props) {
  const { service_id } = await params;
  const { variant } = await searchParams;

  let services: Service[] = [];
  try {
    services = await getServices();
  } catch (caught) {
    return (
      <NotConnected
        detail={caught instanceof Error ? caught.message : String(caught)}
      />
    );
  }

  const service = services.find((entry) => entry.service_id === service_id);

  if (!service || service.status !== "live") {
    return <ServiceUnavailable service={service ?? null} />;
  }

  // Anything unrecognised falls back to the default rather than erroring, so
  // links bookmarked before the gallery existed keep working.
  const chosenVariant =
    variant && isValidVariant(service_id, variant) ? variant : DEFAULT_VARIANT;

  /* The brief picker is filled from the Briefs tab rather than from a list
     typed into required_fields. Adding a row is then the whole job of
     offering a new town or band, and a combination with no written brief
     behind it can never appear as a choice. */
  let extraFields = service.required_fields;
  if (service.service_id === "brief_maker") {
    const options = (await getBriefs()).map(briefLabel);
    extraFields = extraFields.map((field) =>
      field.name === "brief" ? { ...field, options } : field,
    );
  }
  if (service.service_id === "pre_listing_packet") {
    /* Towns come from the archive, not from a list typed into the sheet, so
       the picker can never offer a town we have nothing to say about. */
    const towns = await townOptions();
    const bands = bandOptions();
    extraFields = extraFields.map((field) => {
      if (field.name === "town") return { ...field, options: towns };
      if (field.name === "price_band") return { ...field, options: bands };
      return field;
    });
  }
  if (BRIEF_TOWN_SERVICES.includes(service.service_id)) {
    /* These towns come from the Briefs tab rather than the archive, because
       each of these documents quotes a brief: a guide is those briefs folded
       to a town, and the cost worksheet lifts the town's taxing entities out
       of one verbatim. LCR has closed in towns nobody has written a brief
       for, and offering one of those would produce a document with numbers
       and no words. */
    const towns = await guideTowns();
    extraFields = extraFields.map((field) =>
      field.name === "town" ? { ...field, options: towns } : field,
    );
  }

  const variants = TEMPLATE_VARIANTS[service_id as ServiceId] ?? [];
  const chosen = variants.find((entry) => entry.id === chosenVariant);
  const backHref = variants.length > 0 ? `/templates/${service_id}` : "/";
  const backLabel =
    variants.length > 0 ? "← Back to designs" : "← All marketing pieces";

  return (
    <>
      <nav className="mb-6">
        <Link
          href={backHref}
          className="text-sm font-semibold tracking-wide text-lcr-red hover:underline"
        >
          {backLabel}
        </Link>
      </nav>

      <h1 className="lcr-rule font-[family-name:var(--font-display)] text-2xl leading-tight font-semibold text-lcr-black sm:text-3xl">
        {service.display_name}
      </h1>
      {service.description && (
        <p className="mt-4 max-w-xl text-lcr-ink">{service.description}</p>
      )}
      <p className="mt-2 max-w-xl text-sm text-lcr-muted">
        {service.listing_source === "none"
          ? "No listing needed. The numbers are recomputed from Leslie Cain Realty's own closed transactions the moment we build it, so nothing in it can go stale sitting on a shelf."
          : "Three quick things and you're done — we pull the price, photos, beds and baths straight from the listing so you don't have to type any of it."}
      </p>

      {/* Capped rather than left to the shell. The shell is wide because
          the galleries need to be; a form does not get better at 1152px, it
          gets harder to read down. */}
      <div className="mt-8 max-w-2xl border border-lcr-line bg-lcr-white p-5 sm:p-6">
        <RequestForm
          serviceId={service.service_id}
          displayName={service.display_name}
          listingSource={service.listing_source}
          extraFields={extraFields}
          templateVariant={chosenVariant}
          templateName={chosen?.name}
        />
      </div>
    </>
  );
}
