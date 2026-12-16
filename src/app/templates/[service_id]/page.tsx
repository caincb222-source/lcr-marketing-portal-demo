import Link from "next/link";
import { redirect } from "next/navigation";
import NotConnected from "@/components/NotConnected";
import ServiceUnavailable from "@/components/ServiceUnavailable";
import TemplatePreview from "@/components/TemplatePreview";
import { getServices } from "@/lib/data";
import { TEMPLATE_VARIANTS, type ServiceId } from "@/lib/templates/registry";
import type { Service } from "@/lib/types";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ service_id: string }> };

export async function generateMetadata({ params }: Props) {
  const { service_id } = await params;
  // noindex/nofollow is inherited from the root layout's metadata — nothing
  // here overrides `robots`, so these pages stay out of search results.
  return { title: `Choose a design · ${service_id}` };
}

export default async function TemplateGalleryPage({ params }: Props) {
  const { service_id } = await params;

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

  // Gating is unchanged: same treatment the request form gives a service that
  // isn't live, from the same component.
  if (!service || service.status !== "live") {
    return <ServiceUnavailable service={service ?? null} />;
  }

  const variants = TEMPLATE_VARIANTS[service_id as ServiceId] ?? [];

  // A live service with no designs registered yet (a future non-flyer service,
  // say) has nothing to choose between — send it straight to the form.
  if (variants.length === 0) {
    redirect(`/request/${service_id}`);
  }

  return (
    <>
      <nav className="mb-6">
        <Link
          href="/"
          className="text-sm font-semibold tracking-wide text-lcr-red hover:underline"
        >
          ← All marketing pieces
        </Link>
      </nav>

      <h1 className="lcr-rule font-[family-name:var(--font-display)] text-2xl leading-tight font-semibold text-lcr-black sm:text-3xl">
        {service.display_name} — Choose Your Design
      </h1>
      <p className="mt-4 max-w-xl text-lcr-ink">
        Same listing details, styled a few different ways. Tap a preview to see
        it full size, then pick the one you want.
      </p>

      <section className="mt-8 grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
        {variants.map((variant) => (
          <div
            key={variant.id}
            className="flex flex-col border border-lcr-line bg-lcr-white p-4"
          >
            <TemplatePreview
              variant={variant}
              serviceName={service.display_name}
            />

            <h2 className="mt-4 font-[family-name:var(--font-display)] text-base leading-snug font-semibold text-lcr-black">
              {variant.name}
            </h2>
            <p className="mt-1.5 flex-1 text-sm text-lcr-muted">
              {variant.description}
            </p>

            <Link
              href={`/request/${service_id}?variant=${variant.id}`}
              className="mt-4 block bg-lcr-red px-5 py-3 text-center text-sm font-semibold tracking-[0.12em] text-lcr-white uppercase transition hover:bg-lcr-red-dark"
            >
              Use this design
            </Link>
          </div>
        ))}
      </section>

      <p className="mt-8 text-sm text-lcr-muted">
        Previews use stand-in details. Yours comes back with the real listing,
        your photo and your contact information.
      </p>
    </>
  );
}
