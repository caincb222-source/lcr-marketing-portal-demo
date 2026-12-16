import Link from "next/link";
import NotConnected from "@/components/NotConnected";
import { getRequest, getServices } from "@/lib/data";
import { isValidRequestId, normalizeRequestId } from "@/lib/id";
import {
  DEFAULT_VARIANT,
  TEMPLATE_VARIANTS,
  type ServiceId,
} from "@/lib/templates/registry";
import type { MarketingRequest, RequestStatus } from "@/lib/types";

export const dynamic = "force-dynamic";

export const metadata = { title: "Request status" };

type Props = { params: Promise<{ request_id: string }> };

const COPY: Record<
  RequestStatus,
  { label: string; headline: string; body: string }
> = {
  pending: {
    label: "In the queue",
    headline: "Lined up and waiting",
    body: "The marketing desk picks these up through the business day. Nothing for you to do — it'll come to your inbox.",
  },
  processing: {
    label: "Being built",
    headline: "Being put together now",
    body: "Your piece is in the works. It'll hit your inbox as soon as it's done.",
  },
  awaiting_approval: {
    label: "In review",
    headline: "In review — almost done",
    body: "Your piece is built and sitting with the marketing desk for a final look. It goes out to you the moment it is cleared.",
  },
  complete: {
    label: "Sent",
    headline: "It's on its way",
    body: "Finished and emailed to you. If it hasn't shown up, check your spam folder before you worry.",
  },
  failed: {
    label: "Needs a hand",
    headline: "This one got stuck",
    body: "Something tripped it up and it needs a human. Send the marketing desk your reference number and we'll sort it out.",
  },
};

function StatusPill({ status }: { status: RequestStatus }) {
  const styles: Record<RequestStatus, string> = {
    pending: "bg-lcr-paper text-lcr-muted border-lcr-line",
    processing: "bg-lcr-red-tint text-lcr-red border-lcr-red",
    awaiting_approval: "bg-lcr-red-tint text-lcr-red border-lcr-red",
    complete: "bg-lcr-red text-lcr-white border-lcr-red",
    failed: "bg-lcr-black text-lcr-white border-lcr-black",
  };

  return (
    <span
      className={`inline-block border px-3 py-1 text-xs font-semibold tracking-[0.16em] uppercase ${styles[status]}`}
    >
      {COPY[status].label}
    </span>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  if (!value) return null;
  return (
    <div className="flex flex-col gap-0.5 border-t border-lcr-line py-3 sm:flex-row sm:gap-4">
      <dt className="w-40 shrink-0 text-xs font-semibold tracking-[0.14em] text-lcr-muted uppercase">
        {label}
      </dt>
      <dd className="text-sm text-lcr-ink">{value}</dd>
    </div>
  );
}

function NotFound({ requestId }: { requestId: string }) {
  return (
    <div className="border border-lcr-line bg-lcr-white p-6">
      <h1 className="lcr-rule font-[family-name:var(--font-display)] text-xl font-semibold text-lcr-black">
        No order under that number
      </h1>
      <p className="mt-4 text-lcr-ink">
        We couldn&apos;t find{" "}
        <span className="font-semibold">{requestId || "that reference"}</span>.
        Double-check the number from your confirmation — or just order it again,
        it only takes a minute.
      </p>
      <Link
        href="/"
        className="mt-6 inline-block bg-lcr-red px-5 py-3 text-sm font-semibold tracking-[0.12em] text-lcr-white uppercase hover:bg-lcr-red-dark"
      >
        Back to the gallery
      </Link>
    </div>
  );
}

export default async function StatusPage({ params }: Props) {
  const { request_id } = await params;
  const requestId = normalizeRequestId(decodeURIComponent(request_id));

  if (!isValidRequestId(requestId)) {
    return <NotFound requestId={requestId} />;
  }

  let request: MarketingRequest | null = null;
  let serviceName = "";
  let designName = "";

  try {
    request = await getRequest(requestId);
    if (request) {
      const services = await getServices();
      serviceName =
        services.find((service) => service.service_id === request!.service)
          ?.display_name ?? request.service;

      // Rows written before the gallery existed carry a blank variant; those
      // were fulfilled with the default design, so name it that way rather
      // than leaving the row blank.
      const variantId = request.template_variant || DEFAULT_VARIANT;
      designName =
        (TEMPLATE_VARIANTS[request.service as ServiceId] ?? []).find(
          (entry) => entry.id === variantId,
        )?.name ?? "";
    }
  } catch (caught) {
    return (
      <NotConnected
        detail={caught instanceof Error ? caught.message : String(caught)}
      />
    );
  }

  if (!request) return <NotFound requestId={requestId} />;

  const copy = COPY[request.status];
  const submitted = request.submitted_at
    ? new Date(request.submitted_at).toLocaleString("en-US", {
        dateStyle: "medium",
        timeStyle: "short",
      timeZone: "America/Chicago",
      })
    : "";

  return (
    <div className="border border-lcr-line bg-lcr-white p-6 sm:p-8">
      <StatusPill status={request.status} />

      <h1 className="lcr-rule mt-4 font-[family-name:var(--font-display)] text-2xl font-semibold text-lcr-black sm:text-3xl">
        {copy.headline}
      </h1>
      <p className="mt-4 text-lcr-ink">{copy.body}</p>

      {request.status === "complete" && request.output_url && (
        <a
          href={request.output_url}
          target="_blank"
          rel="noopener noreferrer"
          className="mt-6 inline-block bg-lcr-red px-5 py-3 text-sm font-semibold tracking-[0.12em] text-lcr-white uppercase hover:bg-lcr-red-dark"
        >
          Open your file
        </a>
      )}

      {request.status === "failed" && request.notes && (
        <p className="mt-5 border border-lcr-black bg-lcr-paper px-4 py-3 text-sm text-lcr-ink">
          <span className="font-semibold">What happened: </span>
          {request.notes}
        </p>
      )}

      <dl className="mt-8">
        <Row label="Reference" value={request.request_id} />
        <Row label="Piece" value={serviceName} />
        <Row label="Design" value={designName} />
        <Row
          label="Listing"
          value={request.listing_address || request.listing_mls_id}
        />
        <Row label="Requested by" value={request.agent_name} />
        <Row label="Sending to" value={request.agent_email} />
        <Row label="Ordered" value={submitted} />
      </dl>

      <div className="mt-7 flex flex-col gap-3 sm:flex-row">
        <Link
          href="/"
          className="border border-lcr-line px-5 py-3 text-center text-sm font-semibold tracking-[0.12em] text-lcr-black uppercase hover:border-lcr-red hover:text-lcr-red"
        >
          Order something else
        </Link>
      </div>
    </div>
  );
}
