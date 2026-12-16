import Image from "next/image";
import Link from "next/link";
import { TEMPLATE_VARIANTS, type ServiceId } from "@/lib/templates/registry";
import type { Service } from "@/lib/types";

/**
 * What the card shows is the flyer itself.
 *
 * The design chooser already renders every template against the same
 * fictional 1234 Main Street listing, and those renders are the honest answer
 * to "what am I about to order". What used to sit here was a hand-drawn
 * wireframe -- a grey box where the photo goes, grey bars where the words go
 * -- which is everything an agent could already guess and nothing they needed
 * to know. Ten of them side by side made the gallery look like a placeholder
 * for itself.
 *
 * Shown at the sheet's own 8.5x11 and contained rather than cropped. A flyer
 * cropped to 4/5 loses the masthead off the top and the broker line off the
 * bottom, which are the two parts an agent actually checks.
 */
/**
 * Which design each card in the gallery shows.
 *
 * Every card used to show its v1 render, so ten cards read as one layout
 * printed ten times. Rotating through the three is what gives the page its
 * range. Nothing here claims anything about what an agent receives -- the
 * card leads to the chooser, where all three are offered -- it is a sample
 * of what is behind the click.
 *
 * The order is a fixed sequence rather than `index % 3` because a plain
 * modulo lines the rotation up with the columns: at the three-across
 * breakpoint it puts the same design down an entire column, which reads as
 * a pattern rather than as variety. This sequence was chosen so that no two
 * cards showing the same design ever touch side by side, and none sit
 * directly above one another at the four-across breakpoint either. One pair
 * does stack at three-across; with three designs and ten cards that cannot
 * be avoided at every width at once, and side-by-side repeats were worth
 * more to remove because they show at every width.
 *
 * Longer than the gallery on purpose -- it wraps, so an eleventh flyer needs
 * no thought here.
 */
const DESIGN_ORDER = [0, 1, 2, 1, 2, 0, 1, 0, 1, 2];

function Thumbnail({ service, index }: { service: Service; index: number }) {
  /* Only the numbered designs. The registry also carries the brochure and the
     social pack, which are different assets rather than another way of drawing
     the same flyer, and neither is what this card is advertising. */
  const designs = (TEMPLATE_VARIANTS[service.service_id as ServiceId] ?? []).filter(
    (variant) => /^v\d+$/.test(variant.id),
  );

  const pick = designs.length
    ? DESIGN_ORDER[index % DESIGN_ORDER.length] % designs.length
    : 0;
  const preview = designs[pick]?.preview;

  if (preview) {
    return (
      /* next/image here, unlike below. The old note that the optimizer bought
         nothing was true of a 1.5KB SVG and is not true of a 170KB JPEG with
         ten of them on one page: serving these at the card's real width
         rather than at full size is the difference between a 1.7MB gallery
         and a fraction of it. */
      <span className="relative block aspect-[8.5/11] w-full bg-lcr-white">
        <Image
          src={preview}
          alt=""
          fill
          sizes="(min-width: 1280px) 22vw, (min-width: 1024px) 30vw, (min-width: 640px) 45vw, 90vw"
          className="object-contain"
        />
      </span>
    );
  }

  if (service.thumbnail_url) {
    return (
      // Plain <img> on purpose: this branch exists for a preview URL pasted
      // into the sheet by hand, which next/image would refuse as an
      // unconfigured remote host.
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={service.thumbnail_url}
        alt=""
        className="aspect-[8.5/11] w-full bg-lcr-white object-contain"
        loading="lazy"
      />
    );
  }

  return (
    <div className="flex aspect-[8.5/11] items-center justify-center bg-lcr-red-tint">
      <span className="font-[family-name:var(--font-display)] text-xs tracking-[0.2em] text-lcr-red uppercase">
        {service.category}
      </span>
    </div>
  );
}

export default function ServiceCard({
  service,
  index = 0,
}: {
  service: Service;
  /** Position in the gallery. Decides which design the thumbnail shows. */
  index?: number;
}) {
  const isLive = service.status === "live";

  // Services with registered designs get the "choose your design" step first.
  // Anything without variants still goes straight to the form, so adding a
  // non-flyer service later needs no change here.
  const hasVariants =
    (TEMPLATE_VARIANTS[service.service_id as ServiceId] ?? []).length > 0;
  const destination = hasVariants
    ? `/templates/${service.service_id}`
    : `/request/${service.service_id}`;

  const body = (
    <>
      <div className="relative overflow-hidden border-b border-lcr-line">
        <Thumbnail service={service} index={index} />
        {!isLive && (
          <span className="absolute top-3 left-3 bg-lcr-black px-2 py-1 text-[10px] font-semibold tracking-[0.16em] text-lcr-white uppercase">
            Coming soon
          </span>
        )}
      </div>
      <div className="flex flex-1 flex-col p-4">
        <h2 className="font-[family-name:var(--font-display)] text-base leading-snug font-semibold text-lcr-black">
          {service.display_name}
        </h2>
        {service.description && (
          <p className="mt-1.5 text-sm text-lcr-muted">{service.description}</p>
        )}
        <span
          className={`mt-3 inline-block text-xs font-semibold tracking-[0.14em] uppercase ${
            isLive ? "text-lcr-red" : "text-lcr-muted"
          }`}
        >
          {isLive ? "Request this →" : "Not ready yet"}
        </span>
      </div>
    </>
  );

  if (!isLive) {
    return (
      <div
        aria-disabled="true"
        className="flex flex-col overflow-hidden border border-lcr-line bg-lcr-white opacity-60 grayscale"
      >
        {body}
      </div>
    );
  }

  return (
    <Link
      href={destination}
      className="flex flex-col overflow-hidden border border-lcr-line bg-lcr-white transition hover:-translate-y-0.5 hover:border-lcr-red hover:shadow-md"
    >
      {body}
    </Link>
  );
}
